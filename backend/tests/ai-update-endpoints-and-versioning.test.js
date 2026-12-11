"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { applyAiUpdate } = require("../src/modules/syllabus/services/ai-update-apply.service");
const { proposalService, contentNodes } = require("../src/modules/ai");
const { prisma } = require("../src/shared/lib/db");
const { resolveTopicSdgs } = require("../src/modules/sdg");
const { COURSE_SDG_SELECTION, TOPIC_ROW_ID, TOPIC_SDG_IDS } = require("@syllabus-system/shared");
const { persistFreshGenerationProposal } = require("../src/modules/ai/generation/fresh-generation-proposal");
const { joinReferenceLines } = require("../src/modules/ai/references/citation-matching");

const BASE_UPDATED_AT = new Date("2026-10-11T10:00:00.000Z");
const SAVED_UPDATED_AT = new Date("2026-10-11T10:05:00.000Z");

test("full generation creates durable field-review proposals and preserves fixed cells", async () => {
  const syllabus = createMockSyllabus();
  syllabus.template.structure.loops[1].fields[0].locked = true;
  const db = withDb(syllabus);
  try {
    const proposal = await persistFreshGenerationProposal({
      suggestion: { course_outcomes: [{ code: "WRONG", description: "Generated outcome" }] },
      structure: syllabus.template.structure, currentContents: syllabus.contents,
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", course: syllabus.courses,
    });
    assert.ok(db.aiUpdates.has(proposal.proposalId));
    assert.equal(proposal.groups[0].authorization.mode, "section_rows");
    assert.equal(proposal.groups[0].changes[0].code, "CO1");
    const result = await db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
      groupIds: [proposal.groups[0].id], fieldDecisions: [{ groupId: proposal.groups[0].id,
        rowIndex: 0, field: "description", decision: "accept" }],
      user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(result.contents.course_outcomes[0].description, "Generated outcome");
    assert.equal(result.contents.course_outcomes[0].code, "CO1");
    assert.deepEqual(result.contents.learning_plan, syllabus.contents.learning_plan);
  } finally { db.restore(); }
});

test("fresh proposals retain actual shared-context reads and reject manual changes to those dependencies", async () => {
  const syllabus = createMockSyllabus();
  const db = withDb(syllabus);
  try {
    const proposal = await persistFreshGenerationProposal({
      suggestion: { course_outcomes: [{ code: "CO1", description: "Generated outcome" }] },
      contextReadKeysByKey: { course_outcomes: ["learning_plan"] },
      structure: syllabus.template.structure, currentContents: syllabus.contents,
      syllabusId: syllabus.id, actorId: "user_instructor", course: syllabus.courses,
    });
    const group = proposal.groups[0];
    assert.deepEqual(group.metadata.contextReadKeys, ["learning_plan"]);
    assert.equal(group.baseline.dependencyHashes.learning_plan,
      proposalService.hashSectionContent(syllabus.contents.learning_plan, syllabus.template.structure.loops[0]));
    db.state.contents.learning_plan[0].topic = "Changed after generation";
    await assert.rejects(db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
      groupIds: [group.id], user: { id: "user_instructor", role: "INSTRUCTOR" } }), error => error.status === 409);
  } finally { db.restore(); }
});

for (const order of [["learning_plan", "course_outcomes"], ["course_outcomes", "learning_plan"]]) {
  test(`full generation accepts sections separately in order ${order.join(", ")}`, async () => {
    const syllabus = createMockSyllabus();
    const db = withDb(syllabus);
    try {
      const suggestion = {
        learning_plan: syllabus.contents.learning_plan.map(row => ({ ...row, topic: row.row_type === "care_week" ? row.topic : "Updated topic" })),
        course_outcomes: [{ code: "CO1", description: "Updated outcome" }],
      };
      const proposal = await persistFreshGenerationProposal({ suggestion,
        structure: syllabus.template.structure, currentContents: syllabus.contents,
        syllabusId: syllabus.id, actorId: "user_instructor", course: syllabus.courses });
      for (const section of order) {
        const group = proposal.groups.find(entry => entry.targetSection === section);
        await db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
          groupIds: [group.id], user: { id: "user_instructor", role: "INSTRUCTOR" } });
        assert.deepEqual(db.state.contents[section], suggestion[section]);
      }
      assert.equal(db.aiUpdates.get(proposal.proposalId).status, "APPLIED");
    } finally { db.restore(); }
  });
}

test("full generation keeps intervening manual dependency edits stale", async () => {
  const syllabus = createMockSyllabus();
  const db = withDb(syllabus);
  try {
    const proposal = await persistFreshGenerationProposal({
      suggestion: { learning_plan: syllabus.contents.learning_plan,
        course_outcomes: [{ code: "CO1", description: "Generated outcome" }] },
      structure: syllabus.template.structure, currentContents: syllabus.contents,
      syllabusId: syllabus.id, actorId: "user_instructor", course: syllabus.courses });
    db.state.contents.learning_plan[0].topic = "Manual change";
    const group = proposal.groups.find(entry => entry.targetSection === "course_outcomes");
    await assert.rejects(db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
      groupIds: [group.id], user: { id: "user_instructor", role: "INSTRUCTOR" } }), error => error.status === 409);
    assert.equal(db.state.contents.course_outcomes[0].description, "Outcome 1");
  } finally { db.restore(); }
});

test("groups reading the same context can be accepted separately", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = appendProposal(db.state, { groups: [
      { id: "A", operation: "APPEND", targetSection: "learning_plan",
        metadata: { contextReadKeys: ["course_outcomes"] },
        changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
      { id: "B", operation: "APPEND", targetSection: "notes",
        metadata: { contextReadKeys: ["course_outcomes"] }, changes: "<p>New note.</p>" },
    ] });
    await proposalService.persistProposal(proposal);
    for (const id of ["A", "B"]) await db.apply({ syllabusId: db.state.id,
      proposalId: proposal.proposalId, groupIds: [id], user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(db.aiUpdates.get(proposal.proposalId).status, "APPLIED");
  } finally { db.restore(); }
});

test("a schedule-fit bundle is accepted only as one decision", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const bundle = [
      { sectionKey: "learning_plan", baselineValueHash: "lp-before", approvedValueHash: "lp-after" },
      { sectionKey: "notes", baselineValueHash: "notes-before", approvedValueHash: "notes-after" },
    ];
    const metadata = { scheduleBundle: bundle, plannerVersion: 1, contextReadKeys: ["learning_plan", "notes"] };
    const proposal = appendProposal(db.state, { groups: [
      { id: "plan", operation: "APPEND", targetSection: "learning_plan", metadata,
        changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
      { id: "outline", operation: "APPEND", targetSection: "notes", metadata,
        changes: "<p>Projected outline.</p>" },
    ] });
    await proposalService.persistProposal(proposal);
    const baseline = structuredClone(db.state.contents);
    const request = { syllabusId: db.state.id, proposalId: proposal.proposalId,
      user: { id: "user_instructor", role: "INSTRUCTOR" } };

    await assert.rejects(db.apply({ ...request, groupIds: ["plan"] }),
      error => error.status === 400 && /accepted together/.test(error.message));
    await assert.rejects(db.apply({ ...request, groupIds: ["plan"], rejectedGroupIds: ["outline"] }),
      error => error.status === 400 && /accepted together/.test(error.message));
    assert.deepEqual(db.state.contents, baseline, "a refused joint decision writes nothing");

    const result = await db.apply({ ...request, groupIds: ["plan", "outline"] });
    assert.equal(result.contents.learning_plan.length, 4);
    assert.match(result.contents.notes, /Projected outline\./);
    assert.equal(db.aiUpdates.get(proposal.proposalId).status, "APPLIED");
  } finally { db.restore(); }
});

test("a clarification-chosen Learning Plan subset applies on its own from a reprojection bundle", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const bundle = [{ sectionKey: "learning_plan" }, { sectionKey: "notes" }];
    const proposal = appendProposal(db.state, { groups: [
      { id: "plan", operation: "APPEND", targetSection: "learning_plan",
        metadata: { scheduleBundle: bundle, contextReadKeys: ["learning_plan", "notes"] },
        changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
      { id: "outline", operation: "APPEND", targetSection: "notes",
        metadata: { scheduleBundle: bundle, reprojectedFrom: "learning_plan", contextReadKeys: ["learning_plan"] },
        changes: "<p>Projected outline.</p>" },
    ] });
    await proposalService.persistProposal(proposal);
    const baselineNotes = db.state.contents.notes;
    const result = await db.apply({ syllabusId: db.state.id, proposalId: proposal.proposalId,
      groupIds: ["plan"], user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(result.contents.learning_plan.length, 4, "the chosen Learning Plan group applied");
    assert.equal(result.contents.notes, baselineNotes, "the unchosen outline group is untouched");
  } finally { db.restore(); }
});

// Round 7: the reprojection source key is derived from the actual plan loop
// (resolved by role, as outline-reprojection.js does), never the literal
// "learning_plan" — a template keying its plan loop differently must keep
// the clarification-subset exemption.
test("a clarification subset applies when the learning-plan key is nonstandard", async () => {
  const syllabus = createMockSyllabus();
  syllabus.template.structure.loops[0].name = "weekly_plan";
  syllabus.contents.weekly_plan = syllabus.contents.learning_plan;
  delete syllabus.contents.learning_plan;
  const sourceKey = syllabus.template.structure.loops
    .find(entry => entry.semantic?.role === "learning_plan").name;
  assert.equal(sourceKey, "weekly_plan");
  const db = withDb(syllabus);
  try {
    const bundle = [{ sectionKey: sourceKey }, { sectionKey: "notes" }];
    const proposal = appendProposal(db.state, {
      intent: { operation: "APPEND", targetSection: sourceKey, minimumAdditions: 1 },
      groups: [
        { id: "plan", operation: "APPEND", targetSection: sourceKey,
          metadata: { scheduleBundle: bundle, contextReadKeys: [sourceKey, "notes"] },
          changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
        { id: "outline", operation: "APPEND", targetSection: "notes",
          metadata: { scheduleBundle: bundle, reprojectedFrom: sourceKey, contextReadKeys: [sourceKey] },
          changes: "<p>Projected outline.</p>" },
      ],
    });
    await proposalService.persistProposal(proposal);
    const baselineNotes = db.state.contents.notes;
    const result = await db.apply({ syllabusId: db.state.id, proposalId: proposal.proposalId,
      groupIds: ["plan"], user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(result.contents.weekly_plan.length, 4, "the chosen plan group applied under its nonstandard key");
    assert.equal(result.contents.notes, baselineNotes, "the unchosen outline group is untouched");
  } finally { db.restore(); }
});

// Round-8 regression (live 500 on every segment/clarification apply at
// 8758b527): the exact live shape — REFINE source group applied alone, a
// reprojected outline group left behind with the producer's list-form
// reprojectedFrom, on a nonstandard plan key — must apply 200-equivalent,
// carry the surviving span, and receipt only the source group.
test("round-8 regression: REFINE clarification subset with reprojected outline left behind applies and carries spans", async () => {
  const syllabus = createMockSyllabus();
  syllabus.template.structure.loops[0].name = "weekly_plan";
  syllabus.contents.weekly_plan = syllabus.contents.learning_plan.map(row => ({ ...row }));
  delete syllabus.contents.learning_plan;
  syllabus.contents.weekly_plan[0].topic =
    "Keep <span data-annotation=\"gad\">gender-responsive practice</span> in this topic.";
  const sourceKey = syllabus.template.structure.loops
    .find(entry => entry.semantic?.role === "learning_plan").name;
  const db = withDb(syllabus);
  try {
    const bundle = [{ sectionKey: sourceKey }, { sectionKey: "notes" }];
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
      baselineContents: syllabus.contents,
      groups: [
        { id: "group_1", operation: "REFINE", targetSection: sourceKey, targetRowIndex: 0,
          authorization: { mode: "cells", rowIndex: 0, cells: ["0:topic"] },
          changes: { patch: { topic: "Keep gender-responsive practice in this revised topic." } },
          metadata: { scheduleBundle: bundle, contextReadKeys: [sourceKey, "notes"] } },
        { id: "group_2", operation: "APPEND", targetSection: "notes",
          metadata: { scheduleBundle: bundle, reprojectedFrom: [sourceKey], contextReadKeys: [sourceKey] },
          changes: "<p>Projected outline.</p>" },
      ],
    }));
    const baselineNotes = db.state.contents.notes;
    const result = await db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
      groupIds: ["group_1"], user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.match(result.contents.weekly_plan[0].topic, /<span data-annotation="gad">gender-responsive practice<\/span>/,
      "the surviving span is carried on the REFINE rewrite");
    assert.equal(result.contents.notes, baselineNotes, "the reprojected outline group is left untouched");
    const record = db.aiUpdates.get(proposal.proposalId);
    assert.equal(record.status, "PARTIALLY_APPLIED");
    assert.deepEqual(record.receipt?.appliedGroupIds, ["group_1"], "the receipt records only the applied source group");
  } finally { db.restore(); }
});

test("a REFINE rewrite carries a surviving span forward at apply and drops a removed one", async () => {
  for (const [patch, shouldMark] of [
    ["Keep gender-responsive practice in this revised outcome.", true],
    ["Keep inclusive conduct in this revised outcome.", false],
  ]) {
    const syllabus = createMockSyllabus();
    syllabus.contents.course_outcomes[0].description =
      "Keep <span data-annotation=\"gad\">gender-responsive practice</span> in this outcome.";
    const db = withDb(syllabus);
    try {
      const proposal = await proposalService.persistProposal(proposalService.createProposal({
        syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
        standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
        baselineContents: syllabus.contents,
        groups: [
          { id: "outcome", operation: "REFINE", targetSection: "course_outcomes", targetRowIndex: 0,
            authorization: { mode: "cells", rowIndex: 0, cells: ["0:description"] },
            changes: { patch: { description: patch } } },
        ],
      }));
      const result = await db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
        groupIds: ["outcome"], user: { id: "user_instructor", role: "INSTRUCTOR" } });
      const description = result.contents.course_outcomes[0].description;
      if (shouldMark) {
        assert.match(description, /<span data-annotation="gad">gender-responsive practice<\/span>/,
          "the surviving quote keeps its highlight");
      } else {
        assert.doesNotMatch(description, /data-annotation=/, "the removed quote does not regain a stale highlight");
      }
    } finally { db.restore(); }
  }
});

test("full generation refuses an empty required table without storing a destructive proposal", async () => {
  const syllabus = createMockSyllabus();
  const db = withDb(syllabus);
  try {
    await assert.rejects(persistFreshGenerationProposal({
      suggestion: { course_outcomes: [] }, structure: syllabus.template.structure,
      currentContents: syllabus.contents, syllabusId: syllabus.id,
      actorId: "user_instructor", course: syllabus.courses,
    }), error => error.status === 422 && error.message.includes("empty or incomplete"));
    assert.equal(db.aiUpdates.size, 0);
    assert.deepEqual(db.state.contents, syllabus.contents);
  } finally { db.restore(); }
});

test("§78/M8: bulk regeneration keeps a populated Week-17-like cell and its saved row id", async () => {
  const syllabus = createMockSyllabus();
  const saved = {
    _rowId: "a9df29b0-f71c-47ab-a8e8-4ba09b63183e",
    week: "Week 17",
    topic: "<p><strong>Concept Paper Integration and Implementation Planning</strong></p>",
    row_type: "normal",
    outcomes: "<p><strong>Week 17 objectives:</strong></p><ul><li>Integrate a concept paper</li></ul>",
    resources: "<p>Old lab</p>",
    references: "",
  };
  syllabus.contents.learning_plan = [saved];
  syllabus.template.structure.loops[0].fields = [
    { name: "week", binding: "week_range" },
    { name: "topic", binding: "learning_content" },
    { name: "outcomes", binding: "learning_outcome" },
    { name: "resources", binding: "resources" },
    { name: "row_type", binding: "care_week_flag" },
    { name: "references", binding: "references" },
  ];
  const db = withDb(syllabus);
  try {
    const proposal = await persistFreshGenerationProposal({
      suggestion: { learning_plan: [{
        _rowId: "model-generated-id", week: "Week 17", topic: "", outcomes: "",
        resources: "<p>New lab</p>", row_type: "normal", references: "",
      }] },
      structure: syllabus.template.structure, currentContents: syllabus.contents,
      syllabusId: syllabus.id, actorId: "user_instructor", course: syllabus.courses,
      instruction: "Regenerate the Learning Plan.",
    });
    const group = proposal.groups.find(entry => entry.targetSection === "learning_plan");
    assert.ok(group, "the regenerated row produces a reviewable group");
    assert.equal(group.changes[0].topic, saved.topic, "Week 17 content area preserved verbatim");
    assert.equal(group.changes[0].outcomes, saved.outcomes, "Week 17 outcomes preserved verbatim");
    assert.equal(group.changes[0].resources, "<p>New lab</p>", "a real regeneration still applies");
    assert.equal(group.changes[0].references, "", "blank references stay blank");
    assert.equal(group.changes[0]._rowId, saved._rowId, "saved row identity is stable");
  } finally { db.restore(); }
});

// Mock syllabus data, Prisma-shaped: the row persists `standardsSnapshot`
// (there is no standardsRevision column) and the template declares the actual
// columns each loop owns.
function createMockSyllabus(overrides = {}) {
  return {
    id: "syl_test_1",
    status: "DRAFT",
    archived: false,
    courseId: "course_1",
    programId: "curr_1",
    templateId: "tmpl_1",
    creatorId: "user_instructor",
    standardsSnapshot: { revision: "rev_1", selectedProgramOutcomes: [], managedValues: {} },
    updatedAt: BASE_UPDATED_AT,
    createdAt: BASE_UPDATED_AT,
    contents: {
      learning_plan: [
        { week: "Week 1", topic: "Orientation", row_type: "normal" },
        { week: "Weeks 2-8", topic: "Algorithms", row_type: "normal" },
        { week: "Week 9", topic: "CARE Week", row_type: "care_week" },
      ],
      course_outcomes: [
        { code: "CO1", description: "Outcome 1" },
      ],
      notes: "<p>Original notes.</p>",
    },
    template: {
      id: "tmpl_1",
      structure: {
        loops: [
          {
            name: "learning_plan",
            semantic: { id: "learning-plan-id", role: "learning_plan", confirmed: true },
            binding: "table_instruction",
            fields: [
              { name: "week", binding: "week_range" },
              { name: "topic", binding: "learning_content" },
              { name: "row_type", binding: "care_week_flag" },
            ],
          },
          {
            name: "course_outcomes",
            semantic: { id: "outcomes-id", role: "course_outcomes", confirmed: true },
            binding: "course_outcomes",
            fields: [{ name: "code", binding: "outcome_code" }, { name: "description", binding: "course_outcomes" }],
          },
        ],
      },
    },
    courses: { courseCode: "CS101", title: "Introduction to Algorithms" },
    instructors: [{ id: "user_instructor", name: "Dr. Instructor" }],
    ...overrides,
  };
}

/**
 * The apply path runs inside a Serializable transaction, so it reads the
 * proposal from `syllabus_ai_update` and writes the draft with a conditional
 * update — there is no in-memory apply fallback to fake. This harness stands
 * in for those delegates: `$transaction` hands back the same client, the
 * syllabus row is a mutable in-memory record, and `updateMany` only matches
 * while `updatedAt` still agrees (real optimistic concurrency).
 *
 * `syllabusAiUpdate` is installed as a fake delegate: the checked-in Prisma
 * client in this worktree predates the new model, so the real delegate is
 * undefined until `prisma generate` runs.
 */
function withDb(initialSyllabus, options = {}) {
  const state = {
    ...initialSyllabus,
    contents: structuredClone(initialSyllabus.contents),
    updatedAt: initialSyllabus.updatedAt ?? BASE_UPDATED_AT,
  };
  const aiUpdates = new Map();
  const patches = [];
  let rowLockCount = 0;
  let contentWriteCount = 0;
  let receiptWriteCount = 0;
  const assign = (target, key, value) => {
    patches.push([target, key, Object.prototype.hasOwnProperty.call(target, key), target[key]]);
    target[key] = value;
  };
  const restore = () => {
    for (const [target, key, existed, original] of patches.reverse()) {
      if (existed) target[key] = original;
      else delete target[key];
    }
    patches.length = 0;
  };

  assign(prisma, "$transaction", async (fn) => fn(prisma));
  assign(prisma, "$queryRaw", async (query) => {
    if (query.join("").includes("FOR UPDATE")) rowLockCount += 1;
    return [];
  });
  assign(prisma.syllabus, "findUnique", async () => ({
    ...state,
    contents: structuredClone(state.contents),
  }));
  assign(prisma.syllabus, "updateMany", async ({ where, data }) => {
    contentWriteCount++;
    const expected = where?.updatedAt;
    if (expected && new Date(expected).getTime() !== state.updatedAt.getTime()) {
      return { count: 0 };
    }
    Object.assign(state, structuredClone(data), { updatedAt: SAVED_UPDATED_AT });
    return { count: 1 };
  });
  assign(prisma.syllabus, "update", async ({ data }) => {
    contentWriteCount++;
    Object.assign(state, structuredClone(data), {
      updatedAt: new Date("2026-10-11T10:10:00.000Z"),
    });
    return { ...state, contents: structuredClone(state.contents) };
  });
  assign(prisma.programCourse, "findFirst", async () => null);
  if (options.catalogBooks) assign(prisma.book, "findMany", async () => options.catalogBooks);
  if (options.catalogChunks) assign(prisma.bookChunk, "findMany", async () => options.catalogChunks);
  assign(prisma, "syllabusAiUpdate", {
    create: async ({ data }) => {
      const record = { ...data, createdAt: new Date(), updatedAt: new Date() };
      if (options.failCreate) throw Object.assign(new Error("db down"), { code: "P1001" });
      aiUpdates.set(record.id, record);
      return record;
    },
    findUnique: async ({ where }) => {
      if (where.id) return aiUpdates.get(where.id) ?? null;
      if (where.requestId) {
        return [...aiUpdates.values()].find((r) => r.requestId === where.requestId) ?? null;
      }
      return null;
    },
    update: async ({ where, data }) => {
      receiptWriteCount++;
      const record = aiUpdates.get(where.id);
      if (!record) throw Object.assign(new Error("Record not found"), { code: "P2025" });
      Object.assign(record, data);
      return record;
    },
  });

  return { state, aiUpdates, apply: applyAiUpdate, restore, getRowLockCount: () => rowLockCount,
    getContentWriteCount: () => contentWriteCount, getReceiptWriteCount: () => receiptWriteCount };
}

test("weekly citation apply is independent of additional views but rejects stale purpose, topic and exact record", async () => {
  const { topicCitationBindings, topicSnapshotHash } = require("../src/modules/ai");
  const { canonicalCitation } = require("../src/modules/ai/references/citation-registry");
  for (const scenario of ["additional-rejected", "additional-pending", "additional-first", "additional-edited", "topic-rejected", "purpose-changed", "catalog-changed", "citation-forged"]) {
    const syllabus = createMockSyllabus();
    const book = { id: "cpu-selected", title: "CPU", publishYear: 2026, publisher: "Campus Press", authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
    const citation = scenario === "citation-forged" ? "Wrong Author. 2026. CPU." : canonicalCitation(book);
    syllabus.template.structure.variables = [{ name: "additional", resourceContent: "mixed", referencePurpose: "additional", semantic: { role: "references", confirmed: true } }];
    syllabus.template.structure.loops[0].fields.push({ name: "refs", semantic: { role: "references", confirmed: true } });
    syllabus.contents.additional = "<h4>Tools</h4><p>Zotero</p>";
    for (const row of syllabus.contents.learning_plan) row.refs = "Authored reader";
    syllabus.contents.learning_plan[1] = { ...syllabus.contents.learning_plan[1], _rowId: "week-two", refs: "Authored reader" };
    const mapping = {
      contractVersion: 3, sourceMembership: "weekly", policyVersion: require("@syllabus-system/shared").CITATION_POLICY_VERSION,
      rowId: "week-two", rowIndex: 1, topicField: "topic", topicHash: topicSnapshotHash("CPU"), topicText: "CPU", classification: "instructional",
      topics: [{ id: "t1", text: "CPU", hash: topicSnapshotHash("CPU"), components: [{ id: "t1:c1", phrase: "CPU" }] }],
      sources: [{ sourceId: book.id, bookId: book.id, citationId: `book:${book.id}`, title: book.title,
        identityFingerprint: topicCitationBindings.catalogSourceFingerprint(book), role: "credited", campus: true, inBibliography: false }],
      evidence: [{ evidenceId: "title", sourceId: book.id, basis: "catalog_title", contentHash: "title-hash", text: "CPU", locator: "title" }],
      assignments: [{ componentId: "t1:c1", sourceId: book.id, evidenceId: "title", basis: "catalog_title", method: "direct_phrase", quote: "CPU" }],
      gaps: [], status: "complete", renderedCitations: [citation], citationCellHash: topicCitationBindings.citationCellHash(citation),
      courseContextHash: topicCitationBindings.courseContextFingerprint(syllabus.courses), retrievalStatus: { pathsCompleted: 1, truncated: false, unavailable: false },
    };
    const db = withDb(syllabus, { catalogBooks: [{ ...book, ...(scenario === "catalog-changed" ? { title: "Changed title" } : {}) }] });
    try {
      const groups = [
        { id: "citations", operation: "REFINE", targetSection: "learning_plan", authorization: { mode: "cells", cells: ["1:topic", "1:refs"] },
          changes: { 1: { topic: "CPU", refs: citation } }, metadata: { referenceMapping: [mapping],
            ...(["additional-pending", "additional-first"].includes(scenario) ? { freshGeneration: true } : {}) } },
        ...(["additional-rejected", "additional-pending", "additional-first"].includes(scenario) ? [{ id: "additional", operation: "REGENERATE", targetSection: "additional",
          metadata: { freshGeneration: true }, changes: "<h4>Tools</h4><p>New tool</p>" }] : []),
      ];
      const proposal = await proposalService.persistProposal(proposalService.createProposal({
        syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(), standardsRevision: "rev_1",
        template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents, groups,
      }));
      if (scenario === "purpose-changed") syllabus.template.structure.variables[0].referencePurpose = "bibliography";
      if (scenario === "additional-edited") db.state.contents.additional = "<h4>Organizations</h4><p>Research office</p>";
      if (scenario === "additional-first") await db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["additional"],
        user: { id: "user_instructor", role: "INSTRUCTOR" } });
      const before = structuredClone(db.state.contents);
      const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["citations"],
        user: { id: "user_instructor", role: "INSTRUCTOR" },
        ...(scenario === "additional-rejected" ? { rejectedGroupIds: ["additional"] } : {}),
        ...(scenario === "topic-rejected" ? { fieldDecisions: [
          { groupId: "citations", rowIndex: 1, field: "topic", decision: "reject" },
          { groupId: "citations", rowIndex: 1, field: "refs", decision: "accept" },
        ] } : {}),
      };
      if (["additional-rejected", "additional-pending", "additional-first", "additional-edited", "topic-rejected"].includes(scenario)) {
        const result = await db.apply(request);
        if (scenario === "topic-rejected") {
          // The declined topic keeps its baseline text and its citation is
          // withdrawn atomically instead of failing the whole apply.
          assert.equal(result.contents.learning_plan[1].topic, "Algorithms", "declined topic stays at baseline");
          assert.equal(result.contents.learning_plan[1].refs, "Authored reader", "proposed citation cell is reverted");
          assert.equal(result.contents.learning_plan[1]._referenceMapping, undefined, "no mapping installed on the declined row");
          assert.equal(result.diffSummary?.droppedCitations?.[0]?.rowId, "week-two", "withdrawal is reported in the existing diff summary");
        } else {
          assert.equal(result.contents.learning_plan[1]._referenceMapping.sources[0].bookId, book.id, scenario);
          assert.equal(result.contents.learning_plan[1]._referenceMapping.sources[0].inBibliography, false, scenario);
        }
        assert.equal(result.contents.additional, before.additional, scenario);
        if (scenario === "additional-pending") {
          const completed = await db.apply({ ...request, groupIds: ["additional"] });
          assert.equal(completed.contents.learning_plan[1]._referenceMapping.sources[0].bookId, book.id);
          assert.equal(completed.contents.additional, "<h4>Tools</h4><p>New tool</p>");
        }
      } else {
        await assert.rejects(db.apply(request), error => error.status === 409, scenario);
        assert.deepEqual(db.state.contents, before, scenario);
        assert.equal(db.aiUpdates.get(proposal.proposalId).receipt ?? null, null, scenario);
        assert.equal(db.getContentWriteCount(), 0, scenario);
        assert.equal(db.getReceiptWriteCount(), 0, scenario);
      }
    } finally { db.restore(); }
  }
});

test("v4 retained web snapshots and mixed catalog sources persist only for the effective accepted fields", async context => {
  context.mock.method(globalThis, "fetch", () => assert.fail("Apply must not fetch or refresh web evidence"));
  const { createHash } = require("node:crypto");
  const { topicCitationBindings, topicSnapshotHash } = require("../src/modules/ai");
  const { canonicalCitation } = require("../src/modules/ai/references/citation-registry");
  const { webRecordFingerprint } = require("../src/modules/ai/references/web-reference-tools");
  for (const scenario of ["mixed", "web-only", "old-snapshot", "bibliography", "bibliography-missing", "missing-evidence", "tampered-retained",
    "tampered-snapshot", "replaced-snapshot", "retimed-snapshot", "saved-snapshot", "invalid-prior", "transplanted-prior", "partial", "reject-topic", "reject-citation", "catalog-changed"]) {
    const syllabus = createMockSyllabus();
    const book = { id: "cpu-selected", title: "CPU", publishYear: 2026, publisher: "Campus Press", authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
    const url = "https://research.example.org/ethics";
    const content = "Research ethics requires informed consent and participant confidentiality.";
    const record = { kind: "web", refId: `W${createHash("sha256").update(url).digest("hex")}`, title: "Research ethics guide", url,
      retrievedAt: scenario === "old-snapshot" ? "2021-01-01T00:00:00.000Z" : "2026-11-05T00:00:00.000Z",
      content, contentHash: createHash("sha256").update(content).digest("hex") };
    const webCitation = `${record.title}. (n.d.). ${url}`;
    const bookCitation = canonicalCitation(book);
    const mixed = scenario !== "web-only";
    const topic = mixed ? "CPU and research ethics" : "Research ethics";
    // §67: weekly reference cells join entries with a blank line through the
    // shared helper; citationCellHash() hashes that exact string.
    const citation = mixed ? joinReferenceLines([bookCitation, webCitation]) : webCitation;
    const bibliography = scenario.startsWith("bibliography");
    syllabus.template.structure.variables = [
      { name: "description", binding: "course_description" },
      { name: "references", resourceContent: "mixed", referencePurpose: bibliography ? "bibliography" : "additional", semantic: { role: "references", confirmed: true } },
    ];
    syllabus.template.structure.loops[0].fields.push({ name: "refs", semantic: { role: "references", confirmed: true } }, { name: "activity" });
    syllabus.contents.description = "Computing fundamentals";
    syllabus.contents.references = bibliography ? (scenario === "bibliography-missing" ? bookCitation : citation) : "<h4>Tools</h4><p>Zotero</p>";
    for (const row of syllabus.contents.learning_plan) Object.assign(row, { refs: "Authored reader", activity: "Authored activity" });
    syllabus.contents.learning_plan[1]._rowId = "week-two";
    const mapping = {
      contractVersion: 4, sourceMembership: bibliography ? "bibliography" : "weekly", policyVersion: require("@syllabus-system/shared").CITATION_POLICY_VERSION,
      rowId: "week-two", rowIndex: 1, topicField: "topic", topicHash: topicSnapshotHash(topic), topicText: topic, classification: "instructional",
      topics: [{ id: "t1", text: topic, hash: topicSnapshotHash(topic), components: [
        ...(mixed ? [{ id: "t1:cpu", phrase: "CPU" }] : []), { id: "t1:ethics", phrase: "Research ethics" },
      ] }],
      sources: [
        ...(mixed ? [{ sourceId: book.id, bookId: book.id, citationId: `book:${book.id}`, title: book.title,
          identityFingerprint: topicCitationBindings.catalogSourceFingerprint(book), role: "credited", campus: true, inBibliography: bibliography }] : []),
        { kind: "web", sourceId: record.refId, citationId: record.refId, title: record.title, record,
          identityFingerprint: webRecordFingerprint(record), role: "credited", campus: false, inBibliography: bibliography },
      ],
      evidence: [
        ...(mixed ? [{ evidenceId: "cpu-title", sourceId: book.id, basis: "catalog_title", contentHash: "cpu-title-hash", text: "CPU", locator: "title" }] : []),
        { evidenceId: "ethics-page", sourceId: record.refId, basis: "web_record", contentHash: record.contentHash, text: content, locator: url },
      ],
      assignments: [
        ...(mixed ? [{ componentId: "t1:cpu", sourceId: book.id, evidenceId: "cpu-title", basis: "catalog_title", method: "direct_phrase", quote: "CPU" }] : []),
        { componentId: "t1:ethics", sourceId: record.refId, evidenceId: "ethics-page", basis: "web_record", method: "semantic_judgment", quote: content },
      ],
      gaps: [], status: "complete", renderedCitations: mixed ? [bookCitation, webCitation] : [webCitation], citationCellHash: topicCitationBindings.citationCellHash(citation),
      courseContextHash: topicCitationBindings.courseContextFingerprint({ ...syllabus.courses, description: syllabus.contents.description }),
      retrievalStatus: { pathsCompleted: 1, truncated: false, unavailable: false },
    };
    assert.equal(topicCitationBindings.validateRowMapping(mapping).ok, true, scenario);
    if (["saved-snapshot", "invalid-prior", "transplanted-prior"].includes(scenario)) {
      const prior = { ...structuredClone(mapping), renderedCell: `Previously selected:\n${citation}` };
      prior.citationCellHash = topicCitationBindings.citationCellHash(prior.renderedCell);
      syllabus.contents.learning_plan[1].topic = topic;
      syllabus.contents.learning_plan[1].refs = prior.renderedCell;
      syllabus.contents.learning_plan[1]._referenceMapping = { ...prior, ...(scenario === "invalid-prior" ? { status: "unsupported" } : {}),
        ...(scenario === "transplanted-prior" ? { rowId: "another-row" } : {}) };
    }
    const db = withDb(syllabus, { catalogBooks: [{ ...book, ...(scenario === "catalog-changed" ? { title: "Changed title" } : {}) }] });
    const catalogReads = [];
    prisma.book.findMany = async args => { catalogReads.push(args); return [{ ...book, ...(scenario === "catalog-changed" ? { title: "Changed title" } : {}) }]; };
    try {
      const group = { id: "citations", operation: "REFINE", targetSection: "learning_plan", authorization: { mode: "cells", cells: ["1:topic", "1:refs", "1:activity"] },
        changes: { 1: { topic, refs: citation, activity: "Generated activity" } }, metadata: { referenceMapping: [structuredClone(mapping)],
          referenceEvidence: [{ ...record, renderedCitation: webCitation }] } };
      if (["missing-evidence", "saved-snapshot", "invalid-prior", "transplanted-prior"].includes(scenario)) delete group.metadata.referenceEvidence;
      if (scenario === "tampered-retained") group.metadata.referenceEvidence[0].content += " Altered content";
      const selectedWeb = group.metadata.referenceMapping[0].sources.find(source => source.kind === "web");
      if (scenario === "tampered-snapshot") selectedWeb.record.content += " Altered content";
      if (scenario === "replaced-snapshot") {
        selectedWeb.record.content += " Additional research ethics instruction.";
        selectedWeb.record.contentHash = createHash("sha256").update(selectedWeb.record.content).digest("hex");
        const evidence = group.metadata.referenceMapping[0].evidence.find(item => item.basis === "web_record");
        Object.assign(evidence, { text: selectedWeb.record.content, contentHash: selectedWeb.record.contentHash });
      }
      if (scenario === "retimed-snapshot") selectedWeb.record.retrievedAt = "2026-11-05T00:01:00.000Z";
      selectedWeb.identityFingerprint = webRecordFingerprint(selectedWeb.record);
      const proposal = await proposalService.persistProposal(proposalService.createProposal({
        syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(), standardsRevision: "rev_1",
        template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents, groups: [group],
      }));
      const before = structuredClone(db.state.contents);
      const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["citations"], user: { id: "user_instructor", role: "INSTRUCTOR" },
        ...(["partial", "reject-topic", "reject-citation"].includes(scenario) ? { fieldDecisions: [
          { groupId: "citations", rowIndex: 1, field: "topic", decision: scenario === "reject-topic" ? "reject" : "accept" },
          { groupId: "citations", rowIndex: 1, field: "refs", decision: scenario === "reject-citation" ? "reject" : "accept" },
        ] } : {}),
      };
      if (["mixed", "web-only", "old-snapshot", "bibliography", "saved-snapshot", "partial", "reject-citation", "reject-topic"].includes(scenario)) {
        const result = await db.apply(request);
        assert.equal(result.contents.references, before.references, scenario);
        assert.deepEqual(result.contents.learning_plan[0], before.learning_plan[0], scenario);
        assert.equal(result.contents.learning_plan[1].topic, scenario === "reject-topic" ? "Algorithms" : topic, scenario);
        if (["reject-citation", "reject-topic"].includes(scenario)) {
          assert.equal(result.contents.learning_plan[1].refs, "Authored reader");
          assert.equal(result.contents.learning_plan[1]._referenceMapping, undefined);
        } else {
          const stored = result.contents.learning_plan[1]._referenceMapping;
          assert.equal(stored.contractVersion, 4, scenario);
          assert.deepEqual(stored.sources.find(source => source.kind === "web").record, record, scenario);
          assert.equal(stored.sources.find(source => source.kind === "web").inBibliography, bibliography, scenario);
          assert.deepEqual(db.state.contents.learning_plan[1]._referenceMapping, stored, scenario);
          assert.equal(catalogReads.length, mixed ? 1 : 0, scenario);
          if (mixed) assert.deepEqual(catalogReads[0].where.id.in, [book.id], "web refIds never reach the catalog query");
        }
        if (scenario === "partial") {
          assert.equal(db.aiUpdates.get(proposal.proposalId).status, "PARTIALLY_APPLIED");
          assert.equal(result.contents.learning_plan[1].activity, "Authored activity");
          const completed = await db.apply({ ...request, fieldDecisions: [{ groupId: "citations", rowIndex: 1, field: "activity", decision: "accept" }] });
          assert.equal(completed.contents.learning_plan[1].activity, "Generated activity");
          assert.deepEqual(completed.contents.learning_plan[1]._referenceMapping.sources.find(source => source.kind === "web").record, record);
          assert.equal(db.aiUpdates.get(proposal.proposalId).status, "APPLIED");
        }
      } else {
        await assert.rejects(db.apply(request), error => error.status === 409, scenario);
        assert.deepEqual(db.state.contents, before, scenario);
        assert.equal(db.aiUpdates.get(proposal.proposalId).receipt ?? null, null, scenario);
        assert.equal(db.getContentWriteCount(), 0, scenario);
        assert.equal(db.getReceiptWriteCount(), 0, scenario);
      }
    } finally { db.restore(); }
  }
});

test("citation-bearing apply validates the selected fields, bibliography, context and catalog before writing", async () => {
  const { topicCitationBindings, topicSnapshotHash } = require("../src/modules/ai");
  for (const scenario of ["valid", "rejected-topic", "rejected-bibliography", "stale-context", "stale-catalog", "topic-only"]) {
    const syllabus = createMockSyllabus();
    const book = { id: "cpu-book", title: "CPU", publishYear: 2026, authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: ["https://library.test/?biblionumber=1"] };
    const citation = "Campus Press. 2026. CPU. https://library.test/?biblionumber=1.";
    syllabus.template.structure.variables = [
      { name: "description", binding: "course_description" },
      { name: "bibliography", semantic: { role: "references", confirmed: true } },
    ];
    syllabus.template.structure.loops[0].fields.push({ name: "refs", semantic: { role: "references", confirmed: true } });
    syllabus.contents.description = "Computing fundamentals";
    syllabus.contents.bibliography = scenario === "rejected-bibliography" ? "" : citation;
    for (const row of syllabus.contents.learning_plan) row.refs = "Authored reader";
    syllabus.contents.learning_plan[1] = { ...syllabus.contents.learning_plan[1], _rowId: "week-two", refs: scenario === "topic-only" ? citation : "Authored reader" };
    const mapping = {
      contractVersion: 2, policyVersion: require("@syllabus-system/shared").CITATION_POLICY_VERSION, rowId: "week-two", rowIndex: 1,
      topicField: "topic", topicHash: topicSnapshotHash("CPU"), topicText: "CPU", classification: "instructional",
      topics: [{ id: "t1", text: "CPU", hash: topicSnapshotHash("CPU"), components: [{ id: "t1:c1", phrase: "CPU" }] }],
      sources: [{ sourceId: book.id, bookId: book.id, citationId: "b:1", title: book.title,
        identityFingerprint: topicCitationBindings.catalogSourceFingerprint(book), role: "credited", campus: true, inBibliography: true }],
      evidence: [{ evidenceId: "title", sourceId: book.id, basis: "catalog_title", contentHash: "title-hash", text: "CPU", locator: "title" }],
      assignments: [{ componentId: "t1:c1", sourceId: book.id, evidenceId: "title", basis: "catalog_title", method: "semantic_judgment", quote: "CPU" }],
      gaps: [], status: "complete", renderedCitations: [citation], citationCellHash: topicCitationBindings.citationCellHash(citation),
      courseContextHash: topicCitationBindings.courseContextFingerprint({ ...syllabus.courses, description: scenario === "stale-context" ? "Different assessed context" : syllabus.contents.description }),
      retrievalStatus: { pathsCompleted: 1, truncated: false, unavailable: false },
    };
    if (scenario === "topic-only") syllabus.contents.learning_plan[1]._referenceMapping = { stored: true };
    const db = withDb(syllabus, { catalogBooks: [{ ...book, ...(scenario === "stale-catalog" ? { title: "Changed title" } : {}) }] });
    try {
      const groups = [{ id: "citations", operation: "REFINE", targetSection: "learning_plan",
        authorization: { mode: "cells", cells: ["1:topic", "1:refs"] },
        changes: { 1: { topic: "CPU", refs: citation } }, metadata: { referenceMapping: [mapping] } }];
      if (scenario === "topic-only") {
        groups[0].authorization.cells = ["1:topic"];
        groups[0].changes = { 1: { topic: "CPU" } };
        delete groups[0].metadata;
      }
      if (scenario === "rejected-bibliography") groups.push({ id: "bibliography", operation: "REGENERATE", targetSection: "bibliography", changes: citation });
      const proposal = await proposalService.persistProposal(proposalService.createProposal({
        syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
        standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
        baselineContents: syllabus.contents, groups,
      }));
      const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["citations"],
        user: { id: "user_instructor", role: "INSTRUCTOR" },
        ...(scenario === "rejected-topic" ? { fieldDecisions: [
          { groupId: "citations", rowIndex: 1, field: "topic", decision: "reject" },
          { groupId: "citations", rowIndex: 1, field: "refs", decision: "accept" },
        ] } : {}),
        ...(scenario === "rejected-bibliography" ? { rejectedGroupIds: ["bibliography"] } : {}),
      };
      if (["valid", "topic-only", "rejected-topic"].includes(scenario)) {
        const result = await db.apply(request);
        if (scenario === "rejected-topic") {
          // Declining the proposed topic withdraws its citation atomically;
          // the pre-existing bibliography line is authored content and stays.
          assert.equal(result.contents.learning_plan[1].topic, "Algorithms", scenario);
          assert.equal(result.contents.learning_plan[1].refs, "Authored reader", scenario);
          assert.equal(result.contents.learning_plan[1]._referenceMapping, undefined, scenario);
          assert.equal(result.contents.bibliography, citation, "baseline bibliography line survives");
        } else {
          assert.equal(result.contents.learning_plan[1].topic, "CPU", scenario);
          assert.equal(result.contents.learning_plan[1].refs, citation, scenario);
          assert.equal(result.contents.learning_plan[1]._referenceMapping?.status, scenario === "valid" ? "complete" : undefined, scenario);
        }
        assert.equal(db.aiUpdates.get(proposal.proposalId).status, "APPLIED", scenario);
      } else {
        const reason = { "rejected-topic": /selected topic differs/, "rejected-bibliography": /absent from the selected bibliography/,
          "stale-context": /selected course context differs/, "stale-catalog": /Catalog evidence.*changed/ }[scenario];
        await assert.rejects(db.apply(request), error => error.status === 409 && reason.test(error.message), scenario);
        assert.deepEqual(db.state.contents, syllabus.contents, scenario);
        assert.equal(db.state.updatedAt.getTime(), BASE_UPDATED_AT.getTime(), scenario);
        assert.equal(db.aiUpdates.get(proposal.proposalId).receipt ?? null, null, scenario);
      }
    } finally { db.restore(); }
  }
});

test("cell review accepts one field, rejects another, then accepts only remaining changes", async () => {
  const syllabus = createMockSyllabus();
  syllabus.template.structure.loops.push({ name: "review_table", fields: [
    { name: "a" }, { name: "b" }, { name: "fixed", locked: true },
  ] });
  syllabus.contents.review_table = [
    { a: "A", b: "B", fixed: "Institutional value", [TOPIC_ROW_ID]: "stable-a" },
    { a: "C", b: "D", fixed: "Institutional value", [TOPIC_ROW_ID]: "stable-b" },
  ];
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
      baselineContents: syllabus.contents,
      groups: [{ id: "cells", operation: "REFINE", targetSection: "review_table",
        authorization: { mode: "cells", cells: ["0:a", "0:b", "1:b"] },
        changes: { 0: { a: "New A", b: "New B" }, 1: { b: "New D" } } }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["cells"],
      user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const decide = (field, decision, rowIndex = 0) => db.apply({ ...request,
      fieldDecisions: [{ groupId: "cells", rowIndex, field, decision }] });
    await decide("a", "accept");
    assert.equal(db.state.contents.review_table[0].a, "New A");
    assert.equal(db.state.contents.review_table[0].b, "B");
    assert.equal(db.state.contents.review_table[1].b, "D");
    await decide("a", "accept"); // replay never expands the selection
    await decide("b", "reject");
    assert.equal(db.state.contents.review_table[0].b, "B");
    const beforeInvalid = structuredClone(db.state.contents);
    await assert.rejects(decide("fixed", "accept"), error => error.status === 400);
    assert.deepEqual(db.state.contents, beforeInvalid);
    await assert.rejects(decide("a", "reject"), error => error.status === 409);
    const result = await db.apply(request);
    assert.deepEqual(result.contents.review_table, [
      { ...syllabus.contents.review_table[0], a: "New A" },
      { ...syllabus.contents.review_table[1], b: "New D" },
    ]);
    assert.equal(result.contents.notes, syllabus.contents.notes);
    assert.equal(db.aiUpdates.get(proposal.proposalId).status, "APPLIED");
    await db.apply(request);
    assert.deepEqual(db.state.contents, result.contents);
  } finally { db.restore(); }
});

test("content-range field review supports sequential decisions and retains original rich-text formatting", async () => {
  const syllabus = createMockSyllabus();
  syllabus.template.structure.loops.push({ name: "opaque_richtext_table", fields: [{ name: "a" }, { name: "b" }] });
  syllabus.contents.opaque_richtext_table = [
    { a: '<p style="text-align:justify"><strong>Original A</strong></p>', b: '<p><em>Original B</em></p>' },
    { a: '<p>Original C</p>', b: '<p>Unchanged D</p>' },
  ];
  const nodes = contentNodes(syllabus.contents.opaque_richtext_table);
  const targets = [[0, "a", "Selected A"], [0, "b", "Rejected B"], [1, "a", "Selected C"]].map(([rowIndex, field, replaceText]) => {
    const node = nodes.find(entry => entry.rowIndex === rowIndex && entry.field === field);
    return { nodeId: node.id, findText: node.text, replaceText };
  });
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
      baselineContents: syllabus.contents,
      groups: [{ id: "ranges", operation: "REFINE", targetSection: "opaque_richtext_table",
        authorization: { mode: "content_ranges", ranges: targets.map(({ nodeId, findText }) => ({ nodeId, findText })) },
        changes: { edits: targets } }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["ranges"],
      user: { id: "user_instructor", role: "INSTRUCTOR" } };
    await db.apply({ ...request, fieldDecisions: [{ groupId: "ranges", rowIndex: 0, field: "a", decision: "accept" }] });
    assert.equal(db.state.contents.opaque_richtext_table[0].a, '<p style="text-align:justify"><strong>Selected A</strong></p>');
    assert.equal(db.aiUpdates.get(proposal.proposalId).groups[0].authorization.ranges.length, 2);
    await db.apply({ ...request, fieldDecisions: [{ groupId: "ranges", rowIndex: 0, field: "b", decision: "reject" }] });
    assert.equal(db.state.contents.opaque_richtext_table[0].b, syllabus.contents.opaque_richtext_table[0].b);
    assert.equal(db.aiUpdates.get(proposal.proposalId).groups[0].authorization.ranges.length, 1);
    const result = await db.apply(request);
    assert.equal(result.contents.opaque_richtext_table[1].a, '<p>Selected C</p>');
    assert.equal(result.contents.opaque_richtext_table[1].b, '<p>Unchanged D</p>');
    assert.equal(result.contents.notes, syllabus.contents.notes);
  } finally { db.restore(); }
});

test("cell review rejects stale targets and invalid selections without modifying content", async () => {
  for (const scenario of ["stale", "unknown", "duplicate"]) {
    const syllabus = createMockSyllabus();
    const db = withDb(syllabus);
    try {
      const proposal = await proposalService.persistProposal(proposalService.createProposal({
        syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
        standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
        baselineContents: syllabus.contents,
        groups: [{ id: "cells", targetSection: "course_outcomes",
          operation: scenario === "structural" ? "REGENERATE" : "REFINE",
          authorization: scenario === "structural" ? { mode: "section_rows" }
            : { mode: "cells", rowIndex: 0, cells: ["0:description"] },
          targetRowIndex: scenario === "structural" ? undefined : 0,
          changes: scenario === "structural" ? [
            { code: "CO1", description: "Changed" }, { code: "CO2", description: "Added" },
          ] : { patch: { description: "Changed" } },
        }],
      }));
      if (scenario === "stale") db.state.contents.course_outcomes[0].description = "Concurrent manual edit";
      const before = structuredClone(db.state.contents);
      const decision = { groupId: "cells", rowIndex: 0, field: scenario === "unknown" ? "not_a_field" : "description", decision: "accept" };
      await assert.rejects(db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
        groupIds: ["cells"], fieldDecisions: scenario === "duplicate" ? [decision, decision] : [decision],
        user: { id: "user_instructor", role: "INSTRUCTOR" },
      }), error => error.status === (scenario === "stale" ? 409 : 400));
      assert.deepEqual(db.state.contents, before);
    } finally { db.restore(); }
  }
});

test("new-row field choices are staged and section acceptance preserves rejected fields", async () => {
  const syllabus = createMockSyllabus();
  const db = withDb(syllabus);
  try {
    const rows = [{ code: "CO1", description: "Changed first outcome" }, { code: "CO2", description: "Added second outcome" }];
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
      baselineContents: syllabus.contents,
      groups: [{ id: "new-rows", operation: "REGENERATE", targetSection: "course_outcomes",
        authorization: { mode: "section_rows" }, changes: rows }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["new-rows"],
      user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const before = structuredClone(db.state.contents);
    const accepted = await db.apply({ ...request, fieldDecisions: [{ groupId: "new-rows", rowIndex: 0, field: "description", decision: "accept" }] });
    assert.equal(accepted.fieldReviewStaged, true);
    assert.deepEqual(db.state.contents, before);
    await db.apply({ ...request, fieldDecisions: [{ groupId: "new-rows", rowIndex: 1, field: "description", decision: "reject" }] });
    assert.deepEqual(db.state.contents, before);
    const result = await db.apply(request);
    assert.equal(result.contents.course_outcomes[0].description, "Changed first outcome");
    assert.equal(result.contents.course_outcomes[1].description, "");
    assert.equal(result.contents.course_outcomes[1].code, "CO2");
    assert.equal(result.contents.notes, before.notes);
  } finally { db.restore(); }
});

test("empty generation supports staged field rejection before applying new rows", async () => {
  const syllabus = createMockSyllabus();
  syllabus.contents.course_outcomes = [];
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
      baselineContents: syllabus.contents,
      groups: [{ id: "empty-generation", operation: "REGENERATE", targetSection: "course_outcomes",
        authorization: { mode: "section_rows" }, changes: [{ code: "CO1", description: "Generated outcome" }] }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["empty-generation"],
      user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const decision = await db.apply({ ...request, fieldDecisions: [{ groupId: "empty-generation", rowIndex: 0, field: "description", decision: "reject" }] });
    assert.equal(decision.fieldReviewStaged, true);
    assert.deepEqual(db.state.contents.course_outcomes, []);
    const result = await db.apply(request);
    assert.deepEqual(result.contents.course_outcomes, [{ code: "CO1", description: "" }]);
  } finally { db.restore(); }
});

test("linked proposals stage field choices and apply together without restoring rejected cells", async () => {
  const syllabus = createMockSyllabus();
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses,
      baselineContents: syllabus.contents,
      groups: [
        { id: "outcome", operation: "REFINE", targetSection: "course_outcomes", targetRowIndex: 0,
          authorization: { mode: "cells", rowIndex: 0, cells: ["0:description", "0:code"] },
          changes: { patch: { code: "Wrong code", description: "Selected description" } } },
        { id: "notes", operation: "APPEND", targetSection: "notes", changes: "<p>Related note.</p>",
          metadata: { contextReadKeys: ["course_outcomes"] } },
      ],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId,
      user: { id: "user_instructor", role: "INSTRUCTOR" } };
    for (const [field, decision] of [["description", "accept"], ["code", "reject"]]) {
      const result = await db.apply({ ...request, groupIds: ["outcome"],
        fieldDecisions: [{ groupId: "outcome", rowIndex: 0, field, decision }] });
      assert.equal(result.fieldReviewStaged, true);
      assert.deepEqual(db.state.contents, syllabus.contents);
    }
    const result = await db.apply({ ...request, groupIds: ["outcome", "notes"] });
    assert.deepEqual(result.contents.course_outcomes, [{ code: "CO1", description: "Selected description" }]);
    assert.equal(result.contents.notes, "<p>Original notes.</p><p>Related note.</p>");
  } finally { db.restore(); }
});

function appendProposal(state, overrides = {}) {
  return proposalService.createProposal({
    syllabusId: "syl_test_1",
    actorId: "user_instructor",
    baseUpdatedAt: state.updatedAt.toISOString(),
    standardsRevision: "rev_1",
    template: state.template.structure,
    course: state.courses,
    baselineContents: state.contents,
    constraints: { termWeeks: 18, careWeeks: [9] },
    requestId: `req_${Math.random().toString(36).slice(2)}`,
    intent: {
      operation: "APPEND",
      targetSection: "learning_plan",
      minimumAdditions: 1,
    },
    changes: [{ week: "Week 10", topic: "Graph Traversal", row_type: "normal" }],
    ...overrides,
  });
}

for (const sdg of ["SDG4", "SDG17"]) test(`AI apply enforces topic scope for ${sdg} after canonical rendering`, async () => {
  const syllabus = createMockSyllabus();
  syllabus.template.structure.variables = [{ name: "courseScope", binding: "sdg_focus", valueSource: "user" }];
  syllabus.template.structure.loops[0].fields[1].semantic = { id: "topic-content-id", role: "learning_content", confirmed: true };
  syllabus.contents.courseScope = "SDG4";
  syllabus.choiceSelections = { [COURSE_SDG_SELECTION]: ["SDG4"] };
  const canonical = resolveTopicSdgs(syllabus.contents, syllabus.template.structure, ["SDG4"], syllabus.id).contents;
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(appendProposal({ ...db.state, contents: canonical }, {
      intent: { operation: "REFINE", targetSection: "learning_plan" },
      groups: [{ id: "topic", operation: "REFINE", targetSection: "learning_plan", targetRowIndex: 0,
        authorization: { mode: "cells", rowIndex: 0, cells: ["0:topic"] }, changes: { patch: { topic: `Orientation — ${sdg}` } },
        metadata: { sdgMappings: [{ section: "learning_plan", rowIndex: 0, field: "topic", sourceText: `Orientation — ${sdg}`,
          content: '<p>Orientation</p>' + require("@syllabus-system/shared").renderTopicSdgAnnotation([sdg]), ids: [sdg],
          metadata: JSON.stringify({ version: 1, status: "mapped", content: '<p>Orientation</p>' + require("@syllabus-system/shared").renderTopicSdgAnnotation([sdg]), ids: [sdg] }),
        }] } }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["topic"],
      user: { id: "user_instructor", name: "Dr. Instructor", role: "INSTRUCTOR" } };
    if (sdg === "SDG17") {
      await assert.rejects(db.apply(request), error => error.status === 422 && error.message.includes("must belong"));
      assert.deepEqual(db.state.contents, syllabus.contents);
    } else {
      const result = await db.apply(request);
      assert.equal(result.contents.learning_plan[0][TOPIC_SDG_IDS], '["SDG4"]');
      assert.equal(result.contents.learning_plan[0][TOPIC_ROW_ID], canonical.learning_plan[0][TOPIC_ROW_ID]);
      assert.equal(result.contents.notes, syllabus.contents.notes);
      assert.deepEqual(result.contents.learning_plan.slice(1), canonical.learning_plan.slice(1));
    }
  } finally { db.restore(); }
});

test("applyAiUpdate: independent groups apply separately and replay without duplicate additions", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = appendProposal(db.state, { groups: [
      { id: "A", operation: "APPEND", targetSection: "learning_plan", minimumAdditions: 1, changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
      { id: "B", operation: "APPEND", targetSection: "notes", changes: "<p>Bring a laptop.</p>" },
    ] });
    await proposalService.persistProposal(proposal);
    const user = { id: "user_instructor", role: "INSTRUCTOR" };
    await db.apply({ syllabusId: db.state.id, proposalId: proposal.proposalId, groupIds: ["A"], user });
    assert.equal(db.aiUpdates.get(proposal.proposalId).status, "PARTIALLY_APPLIED");
    assert.equal(db.state.contents.notes, "<p>Original notes.</p>");
    await db.apply({ syllabusId: db.state.id, proposalId: proposal.proposalId, groupIds: ["B"], user });
    assert.equal(db.aiUpdates.get(proposal.proposalId).status, "APPLIED");
    const saved = structuredClone(db.state.contents);
    for (const groupIds of [["A"], ["B"], ["A", "B"]]) {
      await db.apply({ syllabusId: db.state.id, proposalId: proposal.proposalId, groupIds, user });
      assert.deepEqual(db.state.contents, saved);
    }
    assert.equal(saved.learning_plan.length, 4);
    assert.equal(saved.notes, "<p>Original notes.</p><p>Bring a laptop.</p>");
  } finally { db.restore(); }
});

test("accepting remaining groups records section rejections without applying their changes", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = appendProposal(db.state, { groups: [
      { id: "A", operation: "APPEND", targetSection: "course_outcomes", changes: [{ code: "CO2", description: "Rejected outcome" }] },
      { id: "B", operation: "APPEND", targetSection: "learning_plan", changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
      { id: "C", operation: "APPEND", targetSection: "notes", metadata: { contextReadKeys: ["learning_plan"] }, changes: "<p>Rejected note.</p>" },
    ] });
    await proposalService.persistProposal(proposal);
    const original = structuredClone(db.state.contents);
    const request = { syllabusId: db.state.id, proposalId: proposal.proposalId, groupIds: ["B"], rejectedGroupIds: ["A", "C"], user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const result = await db.apply(request);
    assert.deepEqual(result.contents.course_outcomes, original.course_outcomes);
    assert.deepEqual(result.contents.notes, original.notes);
    assert.equal(result.contents.learning_plan.length, original.learning_plan.length + 1);
    assert.deepEqual(result.receipt.appliedGroupIds, ["B"]);
    assert.deepEqual(result.receipt.rejectedGroupIds, ["A", "C"]);
    assert.deepEqual(result.proposal.groups, []);
    const record = db.aiUpdates.get(proposal.proposalId);
    assert.equal(record.status, "APPLIED");
    assert.equal(record.groups.find(group => group.id === "A").metadata.reviewDecision, "reject");
    const saved = structuredClone(db.state.contents);
    const replay = await db.apply(request);
    assert.equal(replay.message, "AI update already applied.");
    assert.deepEqual(db.state.contents, saved);
    await assert.rejects(db.apply({ ...request, groupIds: ["A"], rejectedGroupIds: [] }), error => error.status === 400);
    await assert.rejects(db.apply({ ...request, rejectedGroupIds: ["B"] }), error => error.status === 400 || error.status === 409);
    assert.deepEqual(db.state.contents, saved);
  } finally { db.restore(); }
});

test("group rejection cannot bypass stale dependencies or accept invalid rejection IDs", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = appendProposal(db.state, { groups: [
      { id: "A", operation: "APPEND", targetSection: "course_outcomes", changes: [{ code: "CO2", description: "Rejected outcome" }] },
      { id: "B", operation: "APPEND", targetSection: "learning_plan", changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
    ] });
    await proposalService.persistProposal(proposal);
    const request = { syllabusId: db.state.id, proposalId: proposal.proposalId, groupIds: ["B"], user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const original = structuredClone(db.state.contents);
    for (const rejectedGroupIds of [["unknown"], ["A", "A"], ["B"]]) {
      await assert.rejects(db.apply({ ...request, rejectedGroupIds }), error => error.status === 400);
      assert.deepEqual(db.state.contents, original);
    }
    db.state.contents.course_outcomes[0].description = "Manual intervening edit";
    const manual = structuredClone(db.state.contents);
    await assert.rejects(db.apply({ ...request, rejectedGroupIds: ["A"] }), error => error.status === 409);
    assert.deepEqual(db.state.contents, manual);
    assert.equal(db.aiUpdates.get(proposal.proposalId).groups[0].metadata?.reviewDecision, undefined);
  } finally { db.restore(); }
});

test("applyAiUpdate: incomplete dependent selection and invalid IDs reject without writes", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = appendProposal(db.state, { groups: [
      { id: "A", operation: "APPEND", targetSection: "learning_plan", changes: [{ week: "Week 10", topic: "Graphs", row_type: "normal" }] },
      { id: "B", operation: "APPEND", targetSection: "course_outcomes", changes: [{ code: "CO2", description: "Analyze graphs" }] },
    ] });
    await proposalService.persistProposal(proposal);
    const original = structuredClone(db.state.contents);
    for (const groupIds of [["A"], ["unknown"], ["A", "A"]]) {
      await assert.rejects(db.apply({ syllabusId: db.state.id, proposalId: proposal.proposalId, groupIds, user: { id: "user_instructor", role: "INSTRUCTOR" } }), (error) => error.status === 400);
      assert.deepEqual(db.state.contents, original);
    }
  } finally { db.restore(); }
});

test("Proposal request reuse binds actor, syllabus and the exact instruction", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const options = { requestId: "fixed-id", instruction: "Add one graph lesson." };
    const original = appendProposal(db.state, options);
    await proposalService.persistProposal(original);
    for (const changed of [{ actorId: "other" }, { syllabusId: "other-course" }, { instruction: "Add a sorting lesson." }]) {
      await assert.rejects(proposalService.persistProposal(appendProposal(db.state, { ...options, ...changed })), (error) => error.status === 409);
    }
    const replay = await proposalService.persistProposal(appendProposal(db.state, options));
    assert.equal(replay.proposalId, original.proposalId);
  } finally { db.restore(); }
});

test("applyAiUpdate: rejects unauthenticated request with 401", async () => {
  // Authorization precedes every database touch, so no delegate is needed.
  await assert.rejects(
    async () => {
      await applyAiUpdate({ syllabusId: "syl_test_1", proposalId: "prop_1", user: null });
    },
    (err) => {
      assert.equal(err.status, 401);
      return true;
    },
  );
});

test("applyAiUpdate: rejects unauthorized actor with 403", async () => {
  const db = withDb(createMockSyllabus());
  try {
    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: "prop_1",
          user: { id: "unrelated_user", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 403);
        assert.match(err.message, /syllabus owner/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate: assigned co-instructor can edit another owner's syllabus", async () => {
  const db = withDb(createMockSyllabus({ instructors: [{ id: "co_instructor", name: "Co Instructor" }] }));
  try {
    const proposal = await proposalService.persistProposal(
      appendProposal(db.state, { actorId: "co_instructor" }),
    );
    const result = await db.apply({
      syllabusId: "syl_test_1",
      proposalId: proposal.proposalId,
      user: { id: "co_instructor", role: "INSTRUCTOR" },
    });

    assert.equal(result.contents.learning_plan.at(-1).topic, "Graph Traversal");
  } finally {
    db.restore();
  }
});

test("applyAiUpdate (CC04): rejects submitted or approved draft with 400", async () => {
  const db = withDb(createMockSyllabus({ status: "APPROVED" }));
  try {
    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: "prop_1",
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 400);
        assert.match(err.message, /AI updates can only be applied to editable drafts/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate (CC06): foreign edit lock rejects with 423", async () => {
  const db = withDb(
    createMockSyllabus({
      editLockUserId: "other_user",
      editLockUserName: "Prof. Other",
      editLockExpiresAt: new Date(Date.now() + 60000),
    }),
  );
  try {
    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: "prop_1",
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 423);
        assert.match(err.message, /currently locked by Prof\. Other/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate: unknown proposal rejects with 404", async () => {
  const db = withDb(createMockSyllabus());
  try {
    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: "prop_missing",
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 404);
        assert.match(err.message, /Proposal not found/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate: another user's proposal rejects with 403", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = await proposalService.persistProposal(
      appendProposal(db.state, { actorId: "another_instructor" }),
    );

    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: proposal.proposalId,
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 403);
        assert.match(err.message, /belongs to another user/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate: expired proposal rejects with 410", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = await proposalService.persistProposal(appendProposal(db.state));
    // Expire the durable record; the draft is untouched.
    db.aiUpdates.get(proposal.proposalId).expiresAt = new Date(Date.now() - 1000);

    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: proposal.proposalId,
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 410);
        assert.match(err.message, /Proposal has expired/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate: changed standards revision rejects with 409", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = await proposalService.persistProposal(
      appendProposal(db.state, { standardsRevision: "rev_old" }),
    );
    // Drift is persisted, not invented: the row's snapshot carries the revision.
    db.state.standardsSnapshot = { ...db.state.standardsSnapshot, revision: "rev_new" };

    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: proposal.proposalId,
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 409);
        assert.match(err.message, /Program standards changed/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("applyAiUpdate (CC01): target section edited after generation rejects with 409", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = await proposalService.persistProposal(appendProposal(db.state));
    // An unrelated edit is fine; editing the target section invalidates the
    // delta's indexes and hashes, and must never be rebased.
    db.state.contents.learning_plan[0].topic = "Orientation and Course Policy";

    await assert.rejects(
      async () => {
        await db.apply({
          syllabusId: "syl_test_1",
          proposalId: proposal.proposalId,
          user: { id: "user_instructor", role: "INSTRUCTOR" },
        });
      },
      (err) => {
        assert.equal(err.status, 409);
        assert.match(err.message, /was modified after this suggestion was generated/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("proposal fingerprints ignore only derived SDG cache writes, preserving actual concurrency protection", async () => {
  const { hashSectionContent } = proposalService;
  const rows = [{ _rowId: "row-a", topic: "Computing", _sdgIds: "[4]" }];
  assert.equal(hashSectionContent(rows), hashSectionContent([{ ...rows[0], _sdgMapping: '{"status":"resolved"}' }]));
  for (const change of [{ topic: "Changed" }, { _rowId: "row-b" }, { _sdgIds: "[9]" }]) {
    assert.notEqual(hashSectionContent(rows), hashSectionContent([{ ...rows[0], ...change }]));
  }
  const db = withDb(createMockSyllabus());
  try {
    const proposal = await proposalService.persistProposal(appendProposal(db.state));
    db.state.contents.learning_plan[0]._sdgMapping = '{"status":"none","ids":[]}';
    const result = await db.apply({ syllabusId: "syl_test_1", proposalId: proposal.proposalId, user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(result.contents.learning_plan[0]._sdgMapping, '{"status":"none","ids":[]}');
    assert.ok(result.contents.learning_plan.length > 1);
  } finally { db.restore(); }
});

test("applyAiUpdate: successful application returns canonical response and receipt", async () => {
  const db = withDb(createMockSyllabus());
  try {
    const proposal = await proposalService.persistProposal(appendProposal(db.state));

    const result = await db.apply({
      syllabusId: "syl_test_1",
      proposalId: proposal.proposalId,
      groupIds: [proposal.groups[0].id],
      user: { id: "user_instructor", name: "Dr. Instructor", role: "INSTRUCTOR" },
    });

    assert.equal(result.message, "AI update applied successfully");
    assert.equal(result.syllabusId, "syl_test_1");
    assert.equal(result.updatedAt, SAVED_UPDATED_AT.toISOString());
    assert.equal(result.standardsRevision, "rev_1");
    assert.equal(result.contents.learning_plan.length, 4);
    // Original rows survive in order; the addition lands chronologically.
    assert.deepEqual(result.contents.learning_plan.slice(0, 3), createMockSyllabus().contents.learning_plan);
    assert.equal(result.contents.learning_plan[3].week, "Week 10");
    assert.equal(result.contents.notes, "<p>Original notes.</p>");
    assert.ok(result.receipt);
    assert.equal(result.receipt.proposalId, proposal.proposalId);
    assert.deepEqual(result.receipt.appliedGroupIds, [proposal.groups[0].id]);
    assert.equal(result.receipt.appliedBy, "Dr. Instructor");

    // Idempotent replay: applied receipts survive past expiry and add nothing.
    const replayResult = await db.apply({
      syllabusId: "syl_test_1",
      proposalId: proposal.proposalId,
      user: { id: "user_instructor", name: "Dr. Instructor", role: "INSTRUCTOR" },
    });
    assert.equal(replayResult.message, "AI update already applied.");
    assert.equal(replayResult.receipt.proposalId, proposal.proposalId);
    assert.equal(replayResult.contents.learning_plan.length, 4);
  } finally {
    db.restore();
  }
});

test("applyAiUpdate: proposal could not be stored durably rejects generation with 503", async () => {
  const db = withDb(createMockSyllabus(), { failCreate: true });
  try {
    await assert.rejects(
      async () => {
        await proposalService.persistProposal(appendProposal(db.state));
      },
      (err) => {
        assert.equal(err.status, 503);
        assert.match(err.message, /could not be stored durably/);
        return true;
      },
    );
  } finally {
    db.restore();
  }
});

test("Manual save: version-checked updateDraft", async () => {
  const syllabusService = require("../src/modules/syllabus/syllabus.service");
  const db = withDb(createMockSyllabus());

  try {
    // 1. Mismatched version throws 409
    await assert.rejects(
      async () => {
        await syllabusService.updateDraft(
          "syl_test_1",
          {
            contents: db.state.contents,
            userId: "user_instructor",
            expectedUpdatedAt: "2026-10-11T09:00:00.000Z", // Stale version!
          },
          { user: { id: "user_instructor", role: "INSTRUCTOR" } },
        );
      },
      (err) => {
        assert.equal(err.status, 409);
        assert.match(err.message, /This syllabus changed while saving/);
        return true;
      },
    );

    // 2. Matching version succeeds
    const saved = await syllabusService.updateDraft(
      "syl_test_1",
      {
        contents: db.state.contents,
        userId: "user_instructor",
        expectedUpdatedAt: db.state.updatedAt.toISOString(),
      },
      { user: { id: "user_instructor", role: "INSTRUCTOR" } },
    );

    assert.equal(saved.updatedAt.toISOString(), "2026-10-11T10:10:00.000Z");
    assert.deepEqual(saved.contents, db.state.contents);
  } finally {
    db.restore();
  }
});

test("section save locks the row and merges into the latest contents", async () => {
  const syllabusService = require("../src/modules/syllabus/syllabus.service");
  const db = withDb(createMockSyllabus());
  db.state.contents.learning_plan[0].topic = "Updated in another section save";
  db.state.updatedAt = SAVED_UPDATED_AT;

  try {
    const saved = await syllabusService.updateDraftField("syl_test_1", {
      fieldKey: "notes",
      value: "Saved section content.",
    }, { user: { id: "user_instructor", role: "INSTRUCTOR" } });

    assert.equal(db.getRowLockCount(), 1);
    assert.equal(saved.contents.notes, "Saved section content.");
    assert.equal(saved.contents.learning_plan[0].topic, "Updated in another section save");
  } finally {
    db.restore();
  }
});

test("Manual save: consumed repository revision metadata cannot be restored by a stale form", async () => {
  const syllabusService = require("../src/modules/syllabus/syllabus.service");
  const syllabus = createMockSyllabus();
  syllabus.contents._revisionMeta = { instruction: "Revise a topic", sourceRepositoryId: "approved" };
  const staleContents = structuredClone(syllabus.contents);
  const db = withDb(syllabus);
  try {
    const contents = structuredClone(staleContents);
    delete contents._revisionMeta;
    const consumed = await syllabusService.updateDraft("syl_test_1",
      { contents, expectedUpdatedAt: db.state.updatedAt.toISOString() },
      { user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(consumed.contents._revisionMeta, undefined);
    const saved = await syllabusService.updateDraft("syl_test_1",
      { contents: staleContents, expectedUpdatedAt: db.state.updatedAt.toISOString() },
      { user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(saved.contents._revisionMeta, undefined);
  } finally { db.restore(); }
});

test("Manual save: assigned co-instructor can update another owner's syllabus", async () => {
  const syllabusService = require("../src/modules/syllabus/syllabus.service");
  const db = withDb(createMockSyllabus({ instructors: [{ id: "co_instructor", name: "Co Instructor" }] }));

  try {
    const saved = await syllabusService.updateDraft(
      "syl_test_1",
      { contents: { ...db.state.contents, notes: "Updated by co-instructor." }, userId: "co_instructor" },
      { user: { id: "co_instructor", role: "INSTRUCTOR" } },
    );

    assert.equal(saved.contents.notes, "Updated by co-instructor.");
  } finally {
    db.restore();
  }
});

test("Manual save: unassigned instructor cannot update another owner's syllabus", async () => {
  const syllabusService = require("../src/modules/syllabus/syllabus.service");
  const db = withDb(createMockSyllabus());

  try {
    await assert.rejects(
      syllabusService.updateDraft(
        "syl_test_1",
        { contents: db.state.contents, userId: "unassigned_instructor" },
        { user: { id: "unassigned_instructor", role: "INSTRUCTOR" } },
      ),
      (err) => err.status === 403 && /assigned instructor/.test(err.message),
    );
  } finally {
    db.restore();
  }
});

test("Manual save: Dean Staff can finalize an approved print-queue syllabus", async () => {
  const syllabusService = require("../src/modules/syllabus/syllabus.service");
  const db = withDb(createMockSyllabus({ status: "APPROVED" }));
  const contents = { ...db.state.contents, notes: "Print-ready notes." };

  try {
    const saved = await syllabusService.updateDraft(
      "syl_test_1",
      { contents, userId: "staff_user" },
      { user: { id: "staff_user", role: "STAFF" } },
    );

    assert.equal(saved.contents.notes, "Print-ready notes.");
  } finally {
    db.restore();
  }
});

test("embedded rich-text cells accept and reject independently without rewriting other tables", async () => {
  const { richTextReviewUnits } = require("@syllabus-system/shared");
  const syllabus = createMockSyllabus();
  syllabus.template.structure.variables = [{ name: "opaque_rubrics", richText: true }];
  const html = '<h4>First rubric</h4><table><tr><th>Criterion</th><th>Rating</th></tr><tr><td>Accuracy</td><td><strong>Original A</strong></td></tr><tr><td>Organization</td><td><em>Original B</em></td></tr></table><h4>Second rubric</h4><table><tr><td>Original C</td></tr></table><p>Keep the note.</p>';
  syllabus.contents.opaque_rubrics = html;
  const nodes = contentNodes(html);
  const targets = ["Original A", "Original B", "Original C"].map((findText, index) => ({ nodeId: nodes.find(node => node.text === findText).id, findText, replaceText: `New ${index}` }));
  const units = richTextReviewUnits(html);
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
      standardsRevision: "rev_1", template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents,
      groups: [{ id: "embedded", operation: "REFINE", targetSection: "opaque_rubrics",
        authorization: { mode: "content_ranges", ranges: targets.map(({ nodeId, findText }) => ({ nodeId, findText })) }, changes: { edits: targets } }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["embedded"], user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const decide = (index, decision) => {
      const unit = units.find(unit => unit.nodeIds.includes(targets[index].nodeId));
      return db.apply({ ...request, fieldDecisions: [{ groupId: "embedded", rowIndex: 0, field: unit.key, nodeIds: [targets[index].nodeId], decision }] });
    };
    await assert.rejects(db.apply({ ...request, fieldDecisions: [{ groupId: "embedded", rowIndex: 0, field: "forged", nodeIds: [targets[0].nodeId], decision: "accept" }] }), error => error.status === 400);
    assert.equal(db.state.contents.opaque_rubrics, html);
    await decide(0, "accept");
    assert.equal(db.state.contents.opaque_rubrics, html.replace("Original A", "New 0"));
    await decide(1, "reject");
    assert.equal(db.state.contents.opaque_rubrics, html.replace("Original A", "New 0"));
    const result = await db.apply(request);
    assert.equal(result.contents.opaque_rubrics, html.replace("Original A", "New 0").replace("Original C", "New 2"));
    assert.deepEqual(result.contents.learning_plan, syllabus.contents.learning_plan);
  } finally { db.restore(); }
});

test("v3 operations accept independent edits, reject another, and replay safely", async () => {
  const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
  const syllabus = createMockSyllabus();
  const definition = { name: "opaque_rubrics", richText: true, semantic: { id: "opaque-uuid", role: "generic", confirmed: true } };
  syllabus.template.structure.variables = [definition];
  const html = '<h4>Keep heading</h4><table><tr><td>Original A</td><td>Original B</td></tr><tr><td>Original C</td><td>Unchanged</td></tr></table>';
  syllabus.contents.opaque_rubrics = html;
  const doc = buildOperationDocument({ contents: syllabus.contents, structure: syllabus.template.structure, keys: [definition.name] });
  const cells = [...doc.targets.values()].filter(target => target.kind === "embedded_cell");
  const operations = cells.slice(0, 3).map((cell, index) => ({ id: `op-${index}`, kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null, mark: null, listType: null, count: 1, instruction: "Change the selected cell", dependsOn: [] }));
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(), standardsRevision: "rev_1",
      template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents,
      groups: [{ id: "ops", operation: "REFINE", targetSection: definition.name,
        authorization: { mode: "document_operations", targetSection: definition.name, definition, operations },
        changes: { values: operations.map(operation => ({ operationId: operation.id, value: `New ${operation.id}` })) } }],
    }));
    assert.equal(proposal.contractVersion, 3);
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["ops"], user: { id: "user_instructor", role: "INSTRUCTOR" } };
    await db.apply({ ...request, operationDecisions: [{ groupId: "ops", operationId: "op-0", decision: "accept" }] });
    assert.equal(db.state.contents.opaque_rubrics, html.replace("Original A", "New op-0"));
    const rejected = await db.apply({ ...request, operationDecisions: [{ groupId: "ops", operationId: "op-1", decision: "reject" }] });
    assert.equal(rejected.suggestion.opaque_rubrics, html.replace("Original A", "New op-0").replace("Original C", "New op-2"));
    const accepted = await db.apply(request);
    assert.equal(accepted.contents.opaque_rubrics, rejected.suggestion.opaque_rubrics);
    const replay = await db.apply(request);
    assert.equal(replay.message, "AI update already applied.");
  } finally { db.restore(); }
});

test("v3 saves an independent cell while another cell's linked edits remain pending", async () => {
  const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
  const syllabus = createMockSyllabus();
  const definition = { name: "opaque_rubrics", richText: true, semantic: { id: "opaque-uuid", role: "generic", confirmed: true } };
  syllabus.template.structure.variables = [definition];
  const html = '<table><tr><td>Original A</td><td>Original B</td></tr></table>';
  syllabus.contents.opaque_rubrics = html;
  const doc = buildOperationDocument({ contents: syllabus.contents, structure: syllabus.template.structure, keys: [definition.name] });
  const cells = [...doc.targets.values()].filter(target => target.kind === "embedded_cell");
  const base = { selectionIds: [], anchorId: null, position: "end", findText: null, mark: null, listType: null, count: 1, instruction: "Requested edit", dependsOn: [] };
  const operations = [
    { ...base, id: "replace-a", kind: "replace_text", targetId: cells[0].id },
    { ...base, id: "format-a", kind: "format_text", targetId: cells[0].id, findText: "New A", mark: "bold", dependsOn: ["replace-a"] },
    { ...base, id: "replace-b", kind: "replace_text", targetId: cells[1].id },
  ];
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(), standardsRevision: "rev_1",
      template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents,
      groups: [{ id: "ops", operation: "REFINE", targetSection: definition.name,
        authorization: { mode: "document_operations", targetSection: definition.name, definition, operations },
        changes: { values: [{ operationId: "replace-a", value: "New A" }, { operationId: "replace-b", value: "New B" }] } }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["ops"], user: { id: "user_instructor", role: "INSTRUCTOR" } };
    const decide = (operationId, decision) => db.apply({ ...request, operationDecisions: [{ groupId: "ops", operationId, decision }] });
    await decide("replace-b", "accept");
    assert.equal(db.state.contents.opaque_rubrics, html.replace("Original B", "New B"));
    const staged = await decide("replace-a", "accept");
    assert.equal(staged.fieldReviewStaged, true);
    assert.equal(db.state.contents.opaque_rubrics, html.replace("Original B", "New B"));
    await decide("format-a", "reject");
    assert.equal(db.state.contents.opaque_rubrics, html.replace("Original A", "New A").replace("Original B", "New B"));
    assert.ok(!db.state.contents.opaque_rubrics.includes("<strong>"));
  } finally { db.restore(); }
});

test("v3 formatted list replacements accept one entry and reject another without widening scope", async () => {
  const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
  const syllabus = createMockSyllabus();
  const definition = { name: "opaque_sources", richText: true, semantic: { id: "sources-uuid", role: "generic", confirmed: true } };
  syllabus.template.structure.variables = [definition];
  const html = '<h4>Keep title</h4><ul><li>Original A</li><li>Original B</li></ul>';
  syllabus.contents.opaque_sources = html;
  const doc = buildOperationDocument({ contents: syllabus.contents, structure: syllabus.template.structure, keys: [definition.name] });
  const items = [...doc.targets.values()].filter(target => target.kind === "list_item");
  const operations = items.map((item, index) => ({ id: `citation-${index}`, kind: "replace_text", targetId: item.id, selectionIds: [], anchorId: null, position: "end", findText: null, mark: null, listType: null, count: 1, instruction: "Restyle the selected entry", dependsOn: [] }));
  const db = withDb(syllabus);
  try {
    const proposal = await proposalService.persistProposal(proposalService.createProposal({
      syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(), standardsRevision: "rev_1",
      template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents,
      groups: [{ id: "sources", operation: "REFINE", targetSection: definition.name,
        authorization: { mode: "document_operations", targetSection: definition.name, definition, operations },
        changes: { values: operations.map((operation, index) => ({ operationId: operation.id, value: { text: `Title ${index}.`, marks: [{ findText: `Title ${index}`, mark: "italic" }] } })) } }],
    }));
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["sources"], user: { id: "user_instructor", role: "INSTRUCTOR" } };
    await db.apply({ ...request, operationDecisions: [{ groupId: "sources", operationId: "citation-0", decision: "accept" }] });
    assert.equal(db.state.contents.opaque_sources, html.replace("Original A", "<em>Title 0</em>."));
    await db.apply({ ...request, operationDecisions: [{ groupId: "sources", operationId: "citation-1", decision: "reject" }] });
    assert.equal(db.state.contents.opaque_sources, html.replace("Original A", "<em>Title 0</em>."));
  } finally { db.restore(); }
});

test("a merged proposal carries the review contract per group", () => {
  const syllabus = createMockSyllabus();
  const proposal = proposalService.createProposal({
    syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(),
    template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents,
    groups: [
      { id: "ops", operation: "REFINE", targetSection: "course_description",
        authorization: { mode: "document_operations", targetSection: "course_description", operations: [] }, changes: {} },
      { id: "bulk", operation: "REGENERATE", targetSection: "learning_plan",
        authorization: { mode: "section_rows", targetSection: "learning_plan", fields: [] }, changes: [] },
    ],
  });

  // The proposal-wide value stays the maximum for older clients, while each group
  // carries the contract the client must shape its decision from.
  assert.equal(proposal.contractVersion, 3);
  assert.deepEqual(proposal.groups.map(group => group.contractVersion), [3, 2]);
});

// The routing exists to produce exactly this shape: one request, one proposal, two
// engines. Reviewing it is the instructor's next click, so both decision shapes
// have to survive one apply call and be honored per group.
// Fixture mutation is separate from persistence because the storage stub has to be
// installed in between: the proposal's baseline must be the content it is applied to.
function mixedProposalFixture(syllabus) {
  const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
  const definition = { name: "opaque_rubrics", richText: true, semantic: { id: "opaque-uuid", role: "generic", confirmed: true } };
  syllabus.template.structure.variables = [definition];
  const html = "<table><tr><td>Original A</td><td>Original B</td></tr></table>";
  syllabus.contents.opaque_rubrics = html;
  const doc = buildOperationDocument({ contents: syllabus.contents, structure: syllabus.template.structure, keys: [definition.name] });
  const cell = [...doc.targets.values()].find(target => target.kind === "embedded_cell");
  const operations = [{ id: "op-0", kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: null, mark: null, listType: null, count: 1, instruction: "Rewrite the cell", dependsOn: [] }];
  const proposedPlan = syllabus.contents.learning_plan.map((row, index) =>
    index < 2 ? { ...row, topic: `Rebuilt ${row.topic}` } : row);
  return { definition, html, operations, proposedPlan };
}

async function persistMixedProposal(syllabus, { definition, operations, proposedPlan }) {
  const proposal = await proposalService.persistProposal(proposalService.createProposal({
    syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(), standardsRevision: "rev_1",
    template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents,
    groups: [
      { id: "ops", operation: "REFINE", targetSection: definition.name,
        authorization: { mode: "document_operations", targetSection: definition.name, definition, operations },
        changes: { values: [{ operationId: "op-0", value: "New rubric cell" }] } },
      { id: "bulk", operation: "REGENERATE", targetSection: "learning_plan",
        authorization: { mode: "section_rows", targetSection: "learning_plan", fields: ["topic"] },
        changes: proposedPlan },
    ],
  }));
  return proposal;
}

test("a mixed proposal is reviewed and applied in one request", async () => {
  const syllabus = createMockSyllabus();
  const fixture = mixedProposalFixture(syllabus);
  const db = withDb(syllabus);
  try {
    const proposal = await persistMixedProposal(syllabus, fixture);
    const { html } = fixture;
    const request = { syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["ops", "bulk"], user: { id: "user_instructor", role: "INSTRUCTOR" } };

    const applied = await db.apply({
      ...request,
      operationDecisions: [{ groupId: "ops", operationId: "op-0", decision: "accept" }],
      fieldDecisions: [
        { groupId: "bulk", rowIndex: 0, field: "topic", decision: "accept" },
        { groupId: "bulk", rowIndex: 1, field: "topic", decision: "reject" },
      ],
    });

    assert.equal(applied.contents.opaque_rubrics, html.replace("Original A", "New rubric cell"));
    assert.equal(applied.contents.learning_plan[0].topic, "Rebuilt Orientation");
    assert.equal(applied.contents.learning_plan[1].topic, syllabus.contents.learning_plan[1].topic, "a rejected cell keeps the instructor's own wording");
    assert.equal(applied.contents.learning_plan[2].topic, syllabus.contents.learning_plan[2].topic);
    assert.deepEqual(applied.contents.course_outcomes, syllabus.contents.course_outcomes, "no other section moves");
  } finally {
    db.restore();
  }
});

test("accepting a mixed proposal as sections applies both engines' work", async () => {
  const syllabus = createMockSyllabus();
  const fixture = mixedProposalFixture(syllabus);
  const db = withDb(syllabus);
  try {
    const proposal = await persistMixedProposal(syllabus, fixture);
    const applied = await db.apply({
      syllabusId: syllabus.id, proposalId: proposal.proposalId, groupIds: ["ops", "bulk"],
      user: { id: "user_instructor", role: "INSTRUCTOR" },
    });

    assert.equal(applied.contents.opaque_rubrics, fixture.html.replace("Original A", "New rubric cell"));
    assert.deepEqual(applied.contents.learning_plan, fixture.proposedPlan);
  } finally {
    db.restore();
  }
});

// §94 regression: the standards resolver's grading-criteria normalization is
// not idempotent on content that already carries a redundant parenthesis run.
// A learning_plan proposal read grading_system as context (a dependency, not
// its target); generation fingerprinted it after one more normalization pass
// than apply does, so a no-op Accept was falsely reported as drift. The guard
// must tolerate the cosmetic pass difference while still conflicting on a real
// grading_system edit.
function gradingDependencyFixture() {
  const { formatGradingCriteria } = require("@syllabus-system/shared");
  const syllabus = createMockSyllabus();
  const gradingLoop = {
    name: "grading_system",
    label: "Grading System",
    binding: "grading_system",
    semantic: { id: "grading-id", role: "grading_system", confirmed: true },
    gradingRowBindings: ["classStanding", "examination", "project", "total"],
    fields: [
      { name: "criteria", binding: "grading_criteria", semantic: { role: "grading_criteria", confirmed: true } },
      { name: "percentage", binding: "grading_percentage", semantic: { role: "grading_percentage", confirmed: true } },
    ],
  };
  syllabus.template.structure.loops.push(gradingLoop);
  syllabus.contents.grading_system = [
    { criteria: "<p><strong>Class Standing</strong> ((<span>Deliverables, Participation</span>))</p>", percentage: "<p>50%</p>" },
    { criteria: "<p><strong>Examination</strong> ((<span>Midterm, Finals</span>))</p>", percentage: "<p>30%</p>" },
    { criteria: "<p><strong>Project</strong> (((<span></span><span>(</span><span>Project Rubric Rating (</span><span>System Capstone Project Output for Midterm and Finals)</span>)))</p>", percentage: "<p>20%</p>" },
    { criteria: "<p><strong>TOTAL</strong></p>", percentage: "<p>100%</p>" },
  ];
  const normalized = syllabus.contents.grading_system.map((row, index) => {
    const value = row.criteria;
    const binding = gradingLoop.gradingRowBindings[index];
    return [...Object.entries(row), ["criteria", formatGradingCriteria(value, binding)]];
  }).map(entries => Object.fromEntries(entries));
  return { syllabus, gradingLoop, normalized };
}

async function persistGradingDependencyProposal(syllabus, gradingLoop, dependencyHash, db) {
  const proposal = await proposalService.persistProposal(proposalService.createProposal({
    syllabusId: syllabus.id, actorId: "user_instructor", baseUpdatedAt: BASE_UPDATED_AT.toISOString(), standardsRevision: "rev_1",
    template: syllabus.template.structure, course: syllabus.courses, baselineContents: syllabus.contents,
    groups: [
      { id: "plan", operation: "REFINE", targetSection: "learning_plan",
        authorization: { mode: "cells", cells: ["0:topic"] },
        changes: { 0: { topic: "Updated orientation" } },
        metadata: { contextReadKeys: ["grading_system"] } },
    ],
  }));
  // The proposal was generated against content fingerprinted after one more
  // normalization pass than apply sees. Overwrite the stored dependency hash
  // with that generation-time value; apply re-reads the record from the DB.
  const group = proposal.groups[0];
  group.baseline.dependencyHashes.grading_system = dependencyHash;
  const stored = db.aiUpdates.get(proposal.proposalId);
  stored.groups[0].baseline.dependencyHashes.grading_system = dependencyHash;
  return { proposal, group };
}

test("a cosmetic grading-criteria normalization pass does not stale an unrelated learning_plan dependency", async () => {
  const { syllabus, gradingLoop, normalized } = gradingDependencyFixture();
  const generationContent = { ...syllabus.contents, grading_system: normalized };
  const generationHash = proposalService.hashSectionContent(generationContent.grading_system, gradingLoop);
  const db = withDb(syllabus);
  try {
    const { proposal } = await persistGradingDependencyProposal(syllabus, gradingLoop, generationHash, db);
    const applied = await db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
      groupIds: ["plan"], user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(applied.contents.learning_plan[0].topic, "Updated orientation");
    assert.deepEqual(applied.contents.grading_system, syllabus.contents.grading_system, "the untouched dependency is preserved verbatim");
  } finally { db.restore(); }
});

test("a real grading_system dependency edit still conflicts after the normalization fix", async () => {
  const { syllabus, gradingLoop, normalized } = gradingDependencyFixture();
  const generationHash = proposalService.hashSectionContent(normalized, gradingLoop);
  const db = withDb(syllabus);
  try {
    const { proposal } = await persistGradingDependencyProposal(syllabus, gradingLoop, generationHash, db);
    db.state.contents.grading_system[0].percentage = "<p>99%</p>";
    await assert.rejects(db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
      groupIds: ["plan"], user: { id: "user_instructor", role: "INSTRUCTOR" } }), error => error.status === 409);
  } finally { db.restore(); }
});

// §95: the baseline may have been fingerprinted at FEWER passes than the
// current draft (the cosmetic run grows on every resolver pass, and the draft
// can be saved again before apply). The dependency guard must still accept it.
test("a grading_system baseline from fewer parenthesis passes is still accepted", async () => {
  const { withGradingCriteriaParenthesisCount } = require("@syllabus-system/shared");
  const { syllabus, gradingLoop } = gradingDependencyFixture();
  const cell = syllabus.contents.grading_system[2].criteria;
  const generationRows = syllabus.contents.grading_system.map((row, index) =>
    index === 2 ? { ...row, criteria: withGradingCriteriaParenthesisCount(cell, 2) } : row);
  const generationHash = proposalService.hashSectionContent(generationRows, gradingLoop);
  const currentRows = syllabus.contents.grading_system.map((row, index) =>
    index === 2 ? { ...row, criteria: withGradingCriteriaParenthesisCount(cell, 9) } : row);
  assert.notEqual(proposalService.hashSectionContent(currentRows, gradingLoop), generationHash);
  assert.ok(proposalService.hashSectionContentVariants(currentRows, gradingLoop).includes(generationHash));
  syllabus.contents.grading_system = currentRows;
  const db = withDb(syllabus);
  try {
    const { proposal } = await persistGradingDependencyProposal(syllabus, gradingLoop, generationHash, db);
    const applied = await db.apply({ syllabusId: syllabus.id, proposalId: proposal.proposalId,
      groupIds: ["plan"], user: { id: "user_instructor", role: "INSTRUCTOR" } });
    assert.equal(applied.contents.learning_plan[0].topic, "Updated orientation");
    assert.deepEqual(applied.contents.grading_system, currentRows, "the untouched dependency is preserved verbatim");
  } finally { db.restore(); }
});
