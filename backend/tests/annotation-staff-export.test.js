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

// The render cache is pass-through here: the on-disk cache would serve a
// repeat call without invoking the builder stub, hiding the funnel call.
const realRenderCache = require(path.join(SRC, "modules/templates/render-cache"));
const passThroughRenderCache = {
  ...realRenderCache,
  getOrBuild: async (_key, buildFn) => buildFn(),
};
stubModule("modules/templates/render-cache.js", passThroughRenderCache);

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
const STORED_BY_PROGRAM = {
  "program-1": {
    annotations: [
      { key: "sdg", label: "SDG", name: "Sustainable Development Goal", color: "cyan", guidance: "", auto: true, enabled: true, builtin: true },
      { key: "gad", label: "GAD", name: "Gender and Development", color: "yellow", guidance: "", auto: true, enabled: true, builtin: true },
      { key: "ai", label: "AI", name: "Artificial Intelligence", color: "green", guidance: "", auto: true, enabled: true, builtin: true },
      { key: "dei", label: "DEI", name: "Diversity, Equity and Inclusion", color: "magenta", guidance: "", auto: true, enabled: true, builtin: false },
    ],
  },
  "program-builtins": null,
};
db.prisma = {
  template: { findUnique: async () => ({ id: "tpl-1", name: "Syllabus", path: "templates/test.docx", structure: ROW.template.structure }) },
  syllabus: { findUnique: async () => ROW },
  programSyllabusSettings: {
    findUnique: async ({ where }) => STORED_BY_PROGRAM[where.programId] ?? null,
  },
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

test("programId resolves the program's configured dimensions into the DOCX payload", async () => {
  const { generateTemplateDocument } = requireFresh("modules/templates/template-export.service.js");
  const marked = '<p>A <span data-annotation="dei">inclusive</span> statement</p>';
  const slots = {
    scalars: [{ name: "course_description", richText: true }],
    loops: [{ name: "learning_plan", fields: [{ name: "topics", cellIndex: 1 }] }],
  };
  const data = { course_description: marked, learning_plan: [{ week: 1, topics: marked }] };
  const payloadFor = (dimensions) => realDocbuilder.buildFillArgument("/tmp/template.docx", "/tmp/out.docx", {
    slots, data, lockedFields: {}, defaultFontFamily: "Arial", annotationDimensions: dimensions,
  });

  // With the program's settings row: the custom dimension reaches the builder
  // and ships its Word highlight plus its legend entry.
  builderCalls.length = 0;
  await generateTemplateDocument("tpl-1", {}, { annotations: true, programId: "program-1" });
  assert.equal(builderCalls.length, 1);
  assert.deepEqual(
    builderCalls[0].annotationDimensions.map(item => [item.key, item.color]),
    [["sdg", "cyan"], ["gad", "yellow"], ["ai", "green"], ["dei", "magenta"]],
  );
  const customPlan = payloadFor(builderCalls[0].annotationDimensions);
  assert.equal(customPlan.annotationHighlights.dei, "magenta");
  assert.equal(customPlan.annotationLegend, "Highlights: SDG (cyan), GAD (yellow), AI (green), DEI (magenta)");

  // Built-in-only program: merged defaults, legend unchanged from before.
  builderCalls.length = 0;
  await generateTemplateDocument("tpl-1", {}, { annotations: true, programId: "program-builtins" });
  assert.deepEqual(builderCalls[0].annotationDimensions.map(item => item.key), ["sdg", "gad", "ai"]);
  const builtinsPlan = realDocbuilder.buildFillArgument("/tmp/template.docx", "/tmp/out.docx", {
    slots,
    data: {
      course_description: '<p>A <span data-annotation="sdg">marked</span> statement</p>',
      learning_plan: [{ week: 1, topics: '<p>A <span data-annotation="sdg">marked</span> statement</p>' }],
    },
    lockedFields: {},
    defaultFontFamily: "Arial",
    annotationDimensions: builderCalls[0].annotationDimensions,
  });
  assert.deepEqual(builtinsPlan.annotationHighlights, { sdg: "cyan", gad: "yellow", ai: "green" });
  assert.equal(builtinsPlan.annotationLegend, "Highlights: SDG (cyan), GAD (yellow), AI (green)");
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
  renderCache: passThroughRenderCache,
  structureFingerprint,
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
