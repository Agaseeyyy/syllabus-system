const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const SRC = path.resolve(__dirname, "../src");

function stubModule(relativePath, exports) {
  const resolved = require.resolve(path.join(SRC, relativePath));
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports,
    children: [],
    paths: [],
  };
  return resolved;
}

function requireFresh(relativePath) {
  const resolved = require.resolve(path.join(SRC, relativePath));
  delete require.cache[resolved];
  return require(resolved);
}

// Post-processing passes rewrite the DOCX zip; the stub buffer is not a zip.
stubModule("shared/utils/docx-section-spacing.js", { normalizeDocxSectionSpacing: (buffer) => buffer });
stubModule("shared/utils/docx-table-borders.js", { normalizeDocxTableBorders: (buffer) => buffer });
stubModule("shared/utils/docx-table-plain.js", { neutralizeTableConditionalBold: (buffer) => buffer });
stubModule("shared/lib/document-converter.js", { convertDocxBufferToPdf: async () => Buffer.from("pdf") });

// ── the export funnel coerces the flag once ────────────────────────────────
const builderCalls = [];
const realDocbuilder = require(path.join(SRC, "modules/templates/builder/docbuilder"));
stubModule("modules/templates/builder/docbuilder.js", {
  ...realDocbuilder,
  buildDocumentWithDocbuilder: async (filePath, structure, data, options) => {
    builderCalls.push(options);
    return { buffer: Buffer.from("docx") };
  },
});

const { structureFingerprint } = require(path.join(SRC, "modules/templates/structure/fingerprint"));

const db = require(path.join(SRC, "shared/lib/db"));
const originalPrisma = db.prisma;
const STRUCTURE = {
  compiled: true,
  variables: [],
  loops: [],
  slots: { scalars: [], loops: [] },
};
const ROW = {
  id: "syl-1",
  status: "APPROVED",
  archived: false,
  courseId: "course-1",
  programId: "program-1",
  creatorId: "user-1",
  academicYear: "2025-2026",
  semester: "1",
  yearLevel: "1",
  standardsSnapshot: null,
  choiceSelections: null,
  selectedProgramOutcomes: null,
  templateId: "tpl-1",
  contents: { topics: '<p>a <span data-annotation="sdg">b</span></p>' },
  updatedAt: new Date(),
  template: { id: "tpl-1", name: "Syllabus", path: "templates/test.docx", structure: { ...STRUCTURE, compiledFrom: structureFingerprint(STRUCTURE) } },
  courses: { courseCode: "CS101" },
  instructors: [],
  program: null,
};
db.prisma = {
  template: { findUnique: async () => ({ id: "tpl-1", name: "Syllabus", path: "templates/test.docx", structure: ROW.template.structure }) },
  syllabus: { findUnique: async () => ROW },
};

test("the export funnel accepts only a real boolean true", async () => {
  const { generateTemplateDocument } = requireFresh("modules/templates/template-export.service.js");
  const expected = [
    [undefined, true],
    [true, true],
    [false, false],
    ["true", false],
    ["false", false],
    [1, false],
    [0, false],
    [null, false],
  ];
  for (const [supplied, want] of expected) {
    builderCalls.length = 0;
    await generateTemplateDocument("tpl-1", {}, { annotations: supplied });
    assert.equal(builderCalls.length, 1);
    assert.equal(
      builderCalls[0].annotations,
      want,
      `annotations=${JSON.stringify(supplied)} must reach the builder as ${want}`,
    );
    assert.equal(typeof builderCalls[0].annotations, "boolean", "the builder only ever sees a boolean");
  }
});

// ── every staff document surface threads the flag ──────────────────────────
// (public share forcing false is covered in annotation-export.test.js)
const serviceCalls = [];
stubModule("modules/templates/index.js", {
  templateService: {
    async generateTemplateDocument(id, data, options) {
      serviceCalls.push({ id, options });
      return { buffer: Buffer.from("docx"), template: { name: "tpl" } };
    },
  },
  normalizeProgramPoCoContents: (contents) => contents,
  fillEmptyWithPlaceholders: (contents) => contents,
  validateTemplateData: () => {},
  prefillSelectedProgramOutcomesInContents: (contents) => contents,
  applyCourseMetadataToContents: (contents) => contents,
  normalizeValueSources: (contents) => contents,
  learningPlanColumnRoles: [],
  allowsIndependentWeeklySources: () => false,
});
stubModule("modules/syllabus/index.js", { resolveSyllabusStandards: async () => ({ contents: {} }) });
stubModule("modules/syllabus/services/standards.service.js", { resolveSyllabusStandards: async () => ({ contents: {} }) });

test("repository preview and export thread the flag to the builder", async () => {
  const repository = requireFresh("modules/repository/repository.service.js");
  for (const annotations of [false, true, undefined]) {
    serviceCalls.length = 0;
    await repository.exportRepository({ format: "docx", id: "syl-1", annotations });
    assert.equal(serviceCalls.length, 1);
    assert.equal(serviceCalls[0].options.annotations, annotations, "export forwards the caller's value");
    assert.equal(serviceCalls[0].options.usePlaceholders, true, "existing options still travel");

    serviceCalls.length = 0;
    await repository.previewRepositoryById("syl-1", { annotations });
    assert.equal(serviceCalls.length, 1);
    assert.equal(serviceCalls[0].options.annotations, annotations, "preview forwards the caller's value");
  }
  // No options at all keeps the historical staff default: undefined -> on.
  serviceCalls.length = 0;
  await repository.previewRepositoryById("syl-1");
  assert.equal(serviceCalls[0].options.annotations, undefined);
});

test("syllabus PDF preview threads the flag to the builder", async () => {
  const syllabusService = requireFresh("modules/syllabus/syllabus.service.js");
  for (const annotations of [false, true, undefined]) {
    serviceCalls.length = 0;
    await syllabusService.generateSyllabusPdfPreview("syl-1", {}, { id: "user-1" }, { annotations });
    assert.equal(serviceCalls.length, 1);
    assert.equal(serviceCalls[0].options.annotations, annotations);
  }
  serviceCalls.length = 0;
  await syllabusService.generateSyllabusPdfPreview("syl-1", {}, { id: "user-1" });
  assert.equal(serviceCalls[0].options.annotations, undefined);
});

test.after(() => {
  db.prisma = originalPrisma;
});
