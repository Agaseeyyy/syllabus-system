"use strict";

// Opt-in synthetic PostgreSQL integration gate. The target must be a marked,
// schema-only disposable database, never a saved-data clone or the original.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const target = process.env.TOPIC_CITATION_DISPOSABLE_DATABASE_URL;
if (!target) throw new Error("Set TOPIC_CITATION_DISPOSABLE_DATABASE_URL to a marked disposable database.");
const url = new URL(target);
const database = decodeURIComponent(url.pathname.slice(1));
if (!/^syllabus_citation_gate_[a-f0-9]{12}$/.test(database) || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
  throw new Error("Persistence gate refused: only a local disposable citation-gate database is allowed.");
}
process.env.DATABASE_URL = target;
const { prisma } = require("../src/shared/lib/db");
const { proposalService, topicCitationBindings } = require("../src/modules/ai");
const { planWeeklyCitations } = require("../src/modules/ai/references/topic-citation-planner");
const { canonicalCitation } = require("../src/modules/ai/references/citation-registry");
const { citationPolicy, defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { applyAiUpdate } = require("../src/modules/syllabus/services/ai-update-apply.service");
const { updateDraft } = require("../src/modules/syllabus/syllabus.service");

async function main() {
  const [identity] = await prisma.$queryRaw`SELECT current_database() AS database,
    shobj_description(oid, 'pg_database') AS marker FROM pg_database WHERE datname = current_database()`;
  assert.equal(identity.database, database);
  assert.equal(identity.marker, "opencode:topic-citation-disposable-gate");
  assert.equal(await prisma.syllabus.count(), 0, "Use a fresh schema-only disposable database.");
  assert.equal(await prisma.user.count(), 0, "Existing users must not be used by this gate.");
  assert.equal(await prisma.book.count(), 0, "Catalog fixtures must be synthetic.");

  const user = await prisma.user.create({ data: { id: randomUUID(), name: "Citation Gate Instructor", email: `${randomUUID()}@example.invalid`, role: "INSTRUCTOR" } });
  const course = await prisma.courses.create({ data: { courseCode: "GATE101", title: "Computing fundamentals", units: 3 } });
  const structure = { variables: [
    { name: "description", binding: "user_input", semantic: { id: randomUUID(), role: "course_description", confirmed: true } },
    { name: "bibliography", resourceContent: "references", semantic: { id: randomUUID(), role: "references", confirmed: true } },
    { name: "notes", binding: "user_input" },
  ], loops: [{ name: "plan", semantic: { id: randomUUID(), role: "learning_plan", confirmed: true }, fields: [
    { name: "topic", binding: "user_input", semantic: { id: randomUUID(), role: "learning_content", confirmed: true } },
    { name: "refs", binding: "user_input", semantic: { id: randomUUID(), role: "references", confirmed: true } },
  ] }] };
  const template = await prisma.template.create({ data: { name: "Synthetic citation gate", path: "citation-gate-unused.docx", version: 1, structure } });
  const books = [];
  for (const number of [1, 2]) books.push(await prisma.book.create({ data: {
    title: "CPU", publisher: `Fixture Press ${number}`, publishYear: 2026,
    sourceTags: ["CSPC_LIBRARY"], sourceUrls: [`https://library.example.invalid/?biblionumber=${number}`],
  }, include: { authors: true } }));
  const general = await prisma.book.create({ data: { title: "Introduction to Computing", publisher: "Fixture Press", publishYear: 2026,
    sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://library.example.invalid/?biblionumber=3"] }, include: { authors: true } });
  books.push(general);
  const bibliography = books.map(canonicalCitation).join("\n");
  const baseline = { description: "Synthetic computing course.", bibliography, notes: "Preserve this note.",
    _courseSdgIds: '["SDG4"]', plan: [{ _rowId: randomUUID(), _sdgIds: "[]", topic: "Original topic", refs: "" }] };
  const courseSubject = { title: course.title, code: course.courseCode, description: baseline.description };
  const trial = [{ ...baseline.plan[0], topic: "CPU" }];
  const planned = await planWeeklyCitations(trial, { topicField: "topic", referencesField: "refs" }, {
    referenceText: bibliography, bibliographyBooks: books, selectedBooks: books, allowBibliographyAdditions: false,
    citationPolicy: citationPolicy({ ...defaultCitationRequest(), generalReadingTitles: [general.title] }), courseSubject, client: prisma,
    // Fixed synthetic judgments exercise persistence, not semantic accuracy.
    callModel: async ({ syllabusPrompt, zodSchema }) => {
      const input = JSON.parse(syllabusPrompt);
      if (input.books) return zodSchema.parse({ decisions: input.books.map(book => ({ id: book.id, eligible: true,
        evidenceId: book.evidence[0].evidenceId, quote: book.evidence[0].text, reason: "General computing course background." })) });
      const { cases } = input;
      assert.ok(cases.every(item => item.evidence === "CPU"));
      return zodSchema.parse({ decisions: cases.map(item => ({ id: item.id, verdict: "supported", quote: "CPU" })) });
    },
  });
  assert.equal(planned.mappings[0].status, "complete");
  assert.equal(planned.mappings[0].sources.length, 3);
  assert.equal(planned.mappings[0].assignments.length, 2);
  assert.equal(planned.mappings[0].sources.find(source => source.bookId === general.id).role, "general_reading");
  assert.equal(planned.mappings[0].courseContextHash, topicCitationBindings.courseContextFingerprint(courseSubject));
  const syllabi = [];
  const proposals = [];
  for (const scenario of ["success", "receipt-failure", "stale-topic", "missing-bibliography"]) {
    const syllabus = await prisma.syllabus.create({ data: { academicYear: "2026-2027", semester: "1st Semester", yearLevel: 1,
      status: "DRAFT", archived: false, creatorId: user.id, templateId: template.id, courseId: course.id,
      contents: baseline, choiceSelections: { _courseSdgs: ["SDG4"] }, instructors: { connect: { id: user.id } } } });
    const mapping = structuredClone(planned.mappings[0]);
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: user.id, baseUpdatedAt: syllabus.updatedAt.toISOString(),
      template: structure, course, baselineContents: baseline, instruction: "Replace this topic and its weekly citations with the two selected CPU sources.",
      groups: [{ id: "citations", operation: "REFINE", targetSection: "plan", authorization: { mode: "cells", cells: ["0:topic", "0:refs"] },
        changes: { 0: { topic: "CPU", refs: trial[0].refs } }, metadata: { referenceMapping: [mapping] } }],
    }));
    syllabi.push(syllabus);
    proposals.push(proposal);
    if (scenario === "stale-topic") await prisma.syllabus.update({ where: { id: syllabus.id }, data: {
      contents: { ...baseline, plan: [{ ...baseline.plan[0], topic: "Manual change" }] },
    } });
    if (scenario === "missing-bibliography") await prisma.syllabus.update({ where: { id: syllabus.id }, data: { contents: { ...baseline, bibliography: "" } } });
  }

  await prisma.$executeRawUnsafe(`CREATE FUNCTION citation_gate_refuse_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW."syllabusId" = '${syllabi[1].id}' AND NEW.receipt IS NOT NULL THEN
      RAISE EXCEPTION 'citation_gate_receipt_failure'; END IF; RETURN NEW; END $$`);
  await prisma.$executeRawUnsafe(`CREATE TRIGGER citation_gate_receipt_failure BEFORE UPDATE ON syllabus_ai_update
    FOR EACH ROW EXECUTE FUNCTION citation_gate_refuse_receipt()`);
  const request = index => ({ syllabusId: syllabi[index].id, proposalId: proposals[index].proposalId, groupIds: ["citations"], user });
  const applied = await applyAiUpdate(request(0));
  const saved = await prisma.syllabus.findUniqueOrThrow({ where: { id: syllabi[0].id } });
  const receipt = await prisma.syllabusAiUpdate.findUniqueOrThrow({ where: { id: proposals[0].proposalId } });
  assert.equal(saved.contents.plan[0].topic, "CPU");
  assert.equal(saved.contents.plan[0].refs, trial[0].refs);
  assert.equal(saved.contents.plan[0]._referenceMapping.sources.length, 3);
  assert.equal(saved.contents.plan[0]._referenceMapping.assignments.length, 2);
  assert.equal(saved.contents.plan[0]._referenceMapping.sources.filter(source => source.role === "general_reading").length, 1);
  assert.equal(receipt.status, "APPLIED");
  assert.deepEqual(receipt.receipt.appliedGroupIds, ["citations"]);
  assert.deepEqual(applied.contents, saved.contents);
  const replay = await applyAiUpdate(request(0));
  assert.deepEqual(replay.contents, saved.contents);
  assert.equal((await prisma.syllabus.findUniqueOrThrow({ where: { id: saved.id } })).updatedAt.getTime(), saved.updatedAt.getTime());
  const editorContents = structuredClone(saved.contents);
  delete editorContents.plan[0]._referenceMapping;
  editorContents.notes = "Manual save after acceptance.";
  await updateDraft(saved.id, { contents: editorContents, expectedUpdatedAt: saved.updatedAt.toISOString() }, { user });
  const reloaded = await prisma.syllabus.findUniqueOrThrow({ where: { id: saved.id } });
  assert.equal(reloaded.contents.notes, editorContents.notes);
  assert.deepEqual(reloaded.contents.plan, saved.contents.plan);

  for (const index of [1, 2, 3]) {
    const before = await prisma.syllabus.findUniqueOrThrow({ where: { id: syllabi[index].id } });
    await assert.rejects(applyAiUpdate(request(index)), error => index === 1
      ? error.message.includes("citation_gate_receipt_failure")
      : error.status === 409);
    const after = await prisma.syllabus.findUniqueOrThrow({ where: { id: before.id } });
    assert.deepEqual(after.contents, before.contents);
    assert.equal(after.updatedAt.getTime(), before.updatedAt.getTime());
    const rejected = await prisma.syllabusAiUpdate.findUniqueOrThrow({ where: { id: proposals[index].proposalId } });
    assert.equal(rejected.status, "PROPOSED");
    assert.equal(rejected.receipt, null);
  }
  await prisma.$executeRawUnsafe("DROP TRIGGER citation_gate_receipt_failure ON syllabus_ai_update");
  await prisma.$executeRawUnsafe("DROP FUNCTION citation_gate_refuse_receipt()");
  return { database, syntheticOnly: true, applyCommitted: true, corroboratingSources: 2, generalReadings: 1, receiptCommitted: true,
    replayIdempotent: true, manualSaveReloadPreservedMapping: true, receiptFailureRolledBackContent: true,
    staleTopicRejected: true, missingBibliographyRejected: true, liveModelCalls: 0, browserVerified: false };
}

main().then(result => console.log(JSON.stringify(result))).catch(error => {
  console.error(`Citation persistence gate failed (${error.code ?? error.name}): ${error.message.slice(0, 1200)}`);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
