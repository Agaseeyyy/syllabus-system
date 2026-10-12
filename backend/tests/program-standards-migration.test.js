const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");
const db = require("../src/shared/lib/db");

// Every database operation uses this transaction stub, including the real standards resolver.
// No connection to the preview or source database is opened.
const state = { value: null };
let writes = [];
let rejectDraftWrite = false;
function clientFor(ref) {
  return {
    systemSettings: {
      findUnique: async () => structuredClone(ref.value.settings),
      updateMany: async ({ where, data }) => {
        if (where.updatedAt.getTime() !== ref.value.settings.updatedAt.getTime()) return { count: 0 };
        ref.value.settings = { ...ref.value.settings, ...data,
          standardsRevision: ref.value.settings.standardsRevision + data.standardsRevision.increment,
          updatedAt: new Date("2026-10-11T00:00:00Z"),
        };
        writes.push({ kind: "settings", revision: ref.value.settings.standardsRevision });
        return { count: 1 };
      },
    },
    program: { findUnique: async ({ where }) => ({ id: where.id, name: "Computer Science" }) },
    programSyllabusSettings: {
      findUnique: async ({ where }) => structuredClone(ref.value.programs[where.programId] ?? null),
      create: async ({ data }) => {
        ref.value.programs[data.programId] = { ...structuredClone(data), revision: 1 };
        writes.push({ kind: "program" });
        return ref.value.programs[data.programId];
      },
    },
    choiceCatalog: {
      findUnique: async ({ where }) => structuredClone(ref.value.catalogs.find(catalog =>
        catalog.key === where.key_scopeKey.key && catalog.scopeKey === where.key_scopeKey.scopeKey) ?? null),
      findMany: async () => structuredClone(ref.value.catalogs.filter(catalog => !catalog.archived)),
      create: async ({ data }) => {
        const catalog = { ...structuredClone(data), id: "catalog", revision: 1 };
        ref.value.catalogs.push(catalog);
        writes.push({ kind: "catalog" });
        return catalog;
      },
    },
    template: { findUnique: async ({ where }) => structuredClone(ref.value.templates[where.id] ?? null) },
    courses: { findUnique: async () => structuredClone(ref.value.course) },
    curriculumCourse: { findUnique: async () => structuredClone({
      course: ref.value.course, courseDescription: "Computing methods", prerequisites: "", corequisites: "",
      instructors: [], curriculum: { programId: "program", program: { id: "program", name: "Computer Science" } },
    }) },
    syllabus: {
      findUnique: async ({ where }) => {
        const draft = ref.value.drafts[where.id];
        return draft ? structuredClone({ ...draft, template: ref.value.templates[draft.templateId] }) : null;
      },
      updateMany: async ({ where, data }) => {
        const draft = ref.value.drafts[where.id];
        if (rejectDraftWrite || where.templateId !== draft.templateId || where.updatedAt.getTime() !== draft.updatedAt.getTime() ||
            !where.status.in.includes(draft.status) || draft.archived) return { count: 0 };
        writes.push({ kind: "draft", data: structuredClone(data), sharedRevision: ref.value.settings.standardsRevision });
        ref.value.drafts[where.id] = { ...draft, ...structuredClone(data), updatedAt: new Date("2026-10-11T00:00:00Z") };
        return { count: 1 };
      },
    },
    $transaction: async callback => {
      const transaction = { value: structuredClone(ref.value) };
      const result = await callback(clientFor(transaction));
      ref.value = transaction.value;
      return result;
    },
  };
}

const originalPrisma = db.prisma;
db.prisma = clientFor(state);
const { applyReview } = require("../scripts/migrate-program-standards.cjs");
const { creationContext } = require("../src/modules/settings");
test.after(() => { db.prisma = originalPrisma; });

function fingerprint(template) {
  const serialized = JSON.stringify([template.id, template.version, template.structure, template.lockedFields],
    (_key, value) => value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value);
  return createHash("sha256").update(serialized).digest("hex");
}

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "program-standards-migration-test-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const oldUrl = process.env.DATABASE_URL;
  const oldPreview = process.env.PREVIEW_MODE;
  process.env.DATABASE_URL = "postgresql://stub:stub@localhost/syllabus_standard_fields_preview";
  process.env.PREVIEW_MODE = "true";
  t.after(() => {
    if (oldUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = oldUrl;
    if (oldPreview === undefined) delete process.env.PREVIEW_MODE; else process.env.PREVIEW_MODE = oldPreview;
  });
  const output = [];
  t.mock.method(console, "log", message => output.push(message));
  writes = [];
  rejectDraftWrite = false;
  const old = {
    id: "legacy", version: 1, lockedFields: {}, structure: {
      variables: [{ name: "notes", binding: "notes" }],
      loops: [{ name: "outcomes", fields: [
        { name: "po", binding: "program_outcomes" },
        { name: "pi", binding: "program_indicators" },
        { name: "activity", binding: "activity" },
      ] }],
    },
  };
  const target = {
    id: "managed", version: 2, lockedFields: {}, status: "active", structure: {
      variables: [
        { name: "notes", binding: "notes", valueSource: "user" },
        { name: "dean", binding: "dean_name", valueSource: "program", required: true },
        { name: "formula", binding: "grading_computation", valueSource: "grading", source: { blockId: "computation" } },
      ],
      loops: [
        { name: "outcomes", fields: [
          { name: "po", binding: "program_outcomes", valueSource: "program" },
          { name: "pi", binding: "program_indicators", valueSource: "program" },
          { name: "activity", binding: "activity", valueSource: "user" },
        ] },
        { name: "weights", binding: "grading_system", valueSource: "grading", source: { tableBlockId: "grading" }, fields: [
          { name: "criterion", cellIndex: 0 }, { name: "percentage", cellIndex: 1 },
        ] },
      ],
    },
  };
  state.value = {
    settings: { id: "default", standardsRevision: 3, defaultTemplateId: null,
      sharedSignatories: { dean: { name: "", designation: "Dean" } }, updatedAt: new Date("2026-10-10T00:00:00Z") },
    programs: {}, catalogs: [], templates: { legacy: old, managed: target },
    course: { id: "course", courseCode: "CS101", title: "Computing", units: 3, classes: [{ type: "LECTURE", hours: 3 }] },
    drafts: { draft: {
      id: "draft", templateId: "legacy", courseId: "course", curriculumId: "curriculum",
      academicYear: "2026-2027", semester: "1st Semester", yearLevel: 1, status: "DRAFT", archived: false,
      updatedAt: new Date("2026-10-10T00:00:00Z"), standardsSnapshot: null, selectedProgramOutcomes: [],
      contents: { notes: "Authored teaching notes", outcomes: [{ po: "PO4: Apply computing methods", pi: "PI4: Select a method", activity: "Authored exercise" }] },
    } },
  };
  const review = {
    programs: [{ programId: "program", sourceTemplateId: "legacy", sourceFingerprint: fingerprint(old),
      outcomes: [{ id: "po", code: "PO4", text: "Apply computing methods", indicators: [{ id: "pi", code: "PI4", text: "Select a method" }] }],
      chair: { name: "Reviewed Chair", designation: "Program Chair" },
    }],
    catalogs: [{ key: "goals", label: "Goals", selectionMode: "multiple", options: [{ id: "goal", label: "Computing literacy" }] }],
    sharedSignatories: { dean: { name: "Reviewed Dean", designation: "Dean" } },
    drafts: [{ syllabusId: "draft", expectedUpdatedAt: state.value.drafts.draft.updatedAt.toISOString(),
      fromTemplateId: "legacy", toTemplateId: "managed", targetFingerprint: fingerprint(target),
      fieldMappings: { notes: "notes", outcomes: "outcomes" },
      selectedProgramOutcomeIds: ["po"], rowIdentities: { outcomes: ["po"] }, choiceSelections: {},
    }],
  };
  return { review, output, backupPath: path.join(directory, "before.json") };
}

test("combined migration resolves required dean using the reviewed signatory and new shared revision", async t => {
  const { review, backupPath } = fixture(t);
  await applyReview(review, { apply: true, backupPath });
  const draft = state.value.drafts.draft;
  assert.equal(state.value.settings.standardsRevision, 4);
  assert.equal(draft.contents.dean, "Reviewed Dean");
  assert.equal(draft.contents.notes, "Authored teaching notes");
  assert.equal(draft.contents.outcomes[0].activity, "Authored exercise");
  assert.deepEqual(draft.standardsSnapshot.readiness, []);
  const context = await creationContext({ courseId: "course", curriculumId: "curriculum", templateId: "managed" });
  assert.equal(draft.standardsSnapshot.revision, context.revision);
  assert.ok(writes.findIndex(write => write.kind === "settings") < writes.findIndex(write => write.kind === "draft"));
  const backup = JSON.parse(fs.readFileSync(backupPath, "utf8"));
  assert.equal(backup.sharedSettings.standardsRevision, 3);
  assert.equal(backup.sharedSettings.sharedSignatories.dean.name, "");
  assert.equal(backup.drafts[0].templateId, "legacy");
});

test("dry-run resolves the reviewed policy then rolls back settings, catalogs, programs and drafts", async t => {
  const { review, output, backupPath } = fixture(t);
  const before = structuredClone(state.value);
  await applyReview(review, { apply: false, backupPath });
  assert.deepEqual(state.value, before);
  assert.equal(fs.existsSync(backupPath), false);
  const migrated = writes.find(write => write.kind === "draft");
  assert.equal(migrated.sharedRevision, 4);
  assert.equal(migrated.data.contents.dean, "Reviewed Dean");
  assert.equal(JSON.parse(output.at(-1)).mode, "dry-run");
});

test("a draft write conflict rolls back the reviewed shared policy and preceding catalog writes", async t => {
  const { review, backupPath } = fixture(t);
  const before = structuredClone(state.value);
  rejectDraftWrite = true;
  await assert.rejects(applyReview(review, { apply: true, backupPath }), /changed during migration/);
  assert.deepEqual(state.value, before);
  assert.ok(writes.some(write => write.kind === "settings"));
  assert.ok(writes.some(write => write.kind === "program"));
  assert.ok(writes.some(write => write.kind === "catalog"));
  assert.equal(fs.existsSync(backupPath), true, "before-state backup remains available after rollback");
});

test("strict resolution failure rolls back preceding program and catalog writes", async t => {
  const { review, backupPath } = fixture(t);
  delete review.sharedSignatories;
  const before = structuredClone(state.value);
  await assert.rejects(applyReview(review, { apply: true, backupPath }), /dean signatory/);
  assert.deepEqual(state.value, before);
  assert.ok(writes.some(write => write.kind === "program"));
  assert.ok(writes.some(write => write.kind === "catalog"));
  assert.equal(writes.some(write => write.kind === "draft"), false);
});

test("reapplying the same review preserves snapshots and does not increment shared revision", async t => {
  const { review, output, backupPath } = fixture(t);
  await applyReview(review, { apply: true, backupPath });
  const migrated = structuredClone(state.value);
  writes = [];
  await applyReview(review, { apply: true, backupPath: path.join(path.dirname(backupPath), "before-second.json") });
  assert.deepEqual(state.value, migrated);
  assert.deepEqual(writes, []);
  const summary = JSON.parse(output.at(-1));
  assert.equal(summary.programs[0].action, "unchanged");
  assert.equal(summary.catalogs[0].action, "unchanged");
  assert.equal(summary.drafts[0].action, "unchanged");
});
