const test = require("node:test");
const assert = require("node:assert/strict");

const modelPath = require.resolve("../src/shared/lib/llm-client");
const originalModel = require(modelPath);
require.cache[modelPath].exports = { ...originalModel, getDatabaseConfiguredModel: async () => ({}) };
const { sanitizeMapped, mapImportedTextToContents, applyStoredDefaultsToContents } = require("../src/modules/syllabus/import/mapper");
const { collectImportedSelectionEvidence, resolveImportedSelections } = require("../src/modules/syllabus/import/selections");
require.cache[modelPath].exports = originalModel;
const { DOC_LOOP_ROWS_PREFIX, applyCourseMetadataToContents } = require("../src/modules/templates");
const { resolveStandardFields } = require("../src/modules/settings/standard-fields");
const { applySnapshot } = require("../src/modules/settings/standard-fields");

async function withModelResponses(responses, callback) {
  const aiPath = require.resolve("ai");
  const original = require(aiPath);
  const queue = [...responses];
  require.cache[aiPath].exports = {
    ...original, generateText: async () => ({ text: JSON.stringify(queue.shift() ?? {}), finishReason: "stop" }),
  };
  try { return await callback(); } finally { require.cache[aiPath].exports = original; }
}

async function withModelResponse(response, callback) {
  const aiPath = require.resolve("ai");
  const original = require(aiPath);
  require.cache[aiPath].exports = {
    ...original, generateText: async () => ({ text: JSON.stringify(response), finishReason: "stop" }),
  };
  try { return await callback(); } finally { require.cache[aiPath].exports = original; }
}

const structure = {
  variables: [
    { name: "cover_heading", binding: "course_title", valueSource: "course", locked: true, source: { blockId: "p_1" } },
    { name: "catalog_name", binding: "course_title", valueSource: "course", locked: true, source: { blockId: "tbl_1", cellIndex: 3 } },
    { name: "overview", binding: "course_description", valueSource: "course", locked: true },
    { name: "prior_studies", binding: "prerequisites", valueSource: "course", locked: true },
    { name: "class_meeting", binding: "contact_hours_lec", valueSource: "course", locked: true },
    { name: "practical_meeting", binding: "contact_hours_lab", valueSource: "course", locked: true },
    { name: "global_priorities", binding: "sdg_focus", valueSource: "choice", choiceCatalogKey: "sdg" },
    { name: "institutional_note", valueSource: "template", locked: true },
  ],
  loops: [{ name: "competencies", fields: [
    { name: "target", binding: "program_outcomes", valueSource: "program", locked: true },
    { name: "measure", binding: "program_indicators", valueSource: "program", locked: true },
  ] }],
};
const sourceValues = {
  overview: "<p>Imported description with <em>formatting</em>.</p>", prior_studies: "NONE/IT 3110",
  class_meeting: "3", practical_meeting: "0", global_priorities: "4 - Quality Education",
  institutional_note: "Do not replace institutional policy",
  competencies: [{ target: "Evaluate research ethically", measure: "Apply ethical practices" }],
};
const context = {
  programId: "program-1", revision: "r1", readiness: [],
  outcomes: [{ id: "catalog-b", code: "PO99", text: "Evaluate research ethically", indicators: [] }],
  choiceCatalogs: [{ key: "sdg", fieldNames: ["global_priorities"], selectionMode: "multiple", options: [{ id: "SDG4", label: "Quality Education" }, { id: "retired", label: "Archived option", archived: true }] }],
  signatories: {}, grading: { classStanding: 50, examination: 30, project: 20 },
};

test("imported PO row associations preserve authored cells when catalog selection order changes", async () => {
  const structure = { variables: [], loops: [{ name: "matrix", fields: [
    { name: "po", binding: "program_outcomes", locked: true },
    { name: "note", locked: false },
  ] }] };
  const contents = { matrix: [{ po: "Second source outcome", note: "Second authored note" },
    { po: "First source outcome", note: "First authored note" }] };
  const evidence = await collectImportedSelectionEvidence(contents, structure);
  const matched = await withModelResponse({ selectedProgramOutcomeIds: ["first", "second"], choiceSelections: {},
    outcomeMatches: [{ evidenceIndex: 0, catalogId: "second" }, { evidenceIndex: 1, catalogId: "first" }],
  }, () => resolveImportedSelections({ evidence, context: { ...context, outcomes: [
    { id: "first", text: "First source outcome" }, { id: "second", text: "Second source outcome" },
  ] } }));
  assert.deepEqual(matched.importedRowIdentities.matrix, ["second", "first"]);
  const snapshot = { managedValues: { matrix: [{ po: "First managed outcome" }, { po: "Second managed outcome" }] },
    rowIdentities: { matrix: ["first", "second"] }, readiness: [] };
  const resolved = applySnapshot(contents, structure, snapshot, null, matched.importedRowIdentities);
  assert.equal(resolved.matrix[0].note, "First authored note");
  assert.equal(resolved.matrix[1].note, "Second authored note");
  assert.throws(() => applySnapshot(contents, structure, snapshot, null, { matrix: [null, "first"] }), /Review PO row associations/);
  assert.throws(() => applySnapshot(contents, structure, snapshot, null, { matrix: ["first", "first"] }), /Review PO row associations/);
  const managedStructure = { variables: [], loops: [{ ...structure.loops[0], fields: [
    { name: "po", binding: "program_outcomes", valueSource: "program", locked: true }, { name: "note", locked: false },
  ] }] };
  assert.deepEqual(applyStoredDefaultsToContents({ matrix: [] }, managedStructure, { matrix: contents.matrix }).matrix, []);
  assert.deepEqual(applyStoredDefaultsToContents(contents, managedStructure, { matrix: [{ note: "Template example" }] }), contents);
  await assert.rejects(withModelResponse({ selectedProgramOutcomeIds: ["first"], choiceSelections: {},
    outcomeMatches: [{ evidenceIndex: 5, catalogId: "first" }],
  }, () => resolveImportedSelections({ evidence, context: { ...context, outcomes: [{ id: "first" }] } })), /Could not match imported outcomes/);
});

test("stacked PO evidence matches individual outcomes and preserves neighboring authored cells", async () => {
  const structure = { variables: [], loops: [{ name: "framework", outcomeLayout: "stacked_cell", fields: [
    { name: "po", binding: "program_outcomes", valueSource: "program" },
    { name: "co", binding: "course_outcomes", valueSource: "user" },
    { name: "values", binding: "user_input" },
  ] }] };
  const contents = { framework: [{
    po: "<p><strong>PO1:</strong> First source outcome</p><p><br></p><p><strong>PO2:</strong> Second source outcome</p>",
    co: "<p><em>First authored CO</em></p>", values: "<p>Authored core values</p>",
  }, {
    po: "<p>PO3: Unmatched source outcome</p>", co: "<p>Second authored CO</p>", values: "",
  }] };
  const evidence = await collectImportedSelectionEvidence(contents, structure);
  assert.deepEqual(evidence.outcomes, ["PO1: First source outcome", "PO2: Second source outcome", "PO3: Unmatched source outcome"]);
  assert.deepEqual(evidence.outcomeRows, [
    { loopName: "framework", rowIndex: 0, evidenceIndex: 0, stacked: true },
    { loopName: "framework", rowIndex: 0, evidenceIndex: 1, stacked: true },
    { loopName: "framework", rowIndex: 1, evidenceIndex: 2, stacked: true },
  ]);
  const imported = await withModelResponse({ selectedProgramOutcomeIds: ["second", "first"], choiceSelections: {},
    outcomeMatches: [{ evidenceIndex: 0, catalogId: "first" }, { evidenceIndex: 1, catalogId: "second" }],
  }, () => resolveImportedSelections({ evidence, context: { ...context, outcomes: [
    { id: "first", text: "First source outcome" }, { id: "second", text: "Second source outcome" },
  ] } }));
  assert.deepEqual(imported.importedRowIdentities.framework, ["stacked", "stacked"]);
  const resolved = resolveStandardFields({ contents, structure, context: { ...context, outcomes: [
    { id: "first", code: "PO99", text: "First source outcome", indicators: [] },
    { id: "second", code: "PO50", text: "Second source outcome", indicators: [] },
  ] }, selectedIds: imported.selectedProgramOutcomeIds, importedRowIdentities: imported.importedRowIdentities });
  assert.deepEqual(resolved.snapshot.rowIdentities.framework, ["stacked"]);
  assert.equal(resolved.contents.framework.length, 1);
  assert.equal(resolved.contents.framework[0].co, "<p><em>First authored CO</em></p>\n\n<p>Second authored CO</p>");
  assert.equal(resolved.contents.framework[0].values, contents.framework[0].values);
  assert.match(resolved.contents.framework[0].po, /Second source outcome[\s\S]*First source outcome/);
  assert.doesNotMatch(resolved.contents.framework[0].po, /Unmatched/);
  await assert.rejects(withModelResponse({ selectedProgramOutcomeIds: ["first"], choiceSelections: {},
    outcomeMatches: [{ evidenceIndex: 0, catalogId: "first" }, { evidenceIndex: 0, catalogId: "first" }],
  }, () => resolveImportedSelections({ evidence, context: { ...context, outcomes: [{ id: "first" }] } })), /Could not match imported outcomes/);
});

test("outcome evidence preserves wrapped descriptions and separates unnumbered records", async () => {
  const evidence = await collectImportedSelectionEvidence({
    po: "<p>PO1: First part</p><p>continued description</p><p>PO2: Second outcome</p>",
    framework: [{ po: "<ul><li>Unnumbered first outcome</li><li>Unnumbered second outcome</li></ul>" }],
    [`${DOC_LOOP_ROWS_PREFIX}framework`]: [{ po: "<p>Unnumbered first outcome</p><p>Unnumbered second outcome</p>" }],
  }, { variables: [{ name: "po", binding: "program_outcomes" }], loops: [{ name: "framework",
    outcomeLayout: "stacked_cell", fields: [{ name: "po", binding: "program_outcomes" }],
  }] });
  assert.deepEqual(evidence.outcomes, ["PO1: First part continued description", "PO2: Second outcome",
    "Unnumbered first outcome", "Unnumbered second outcome"]);
  assert.deepEqual(evidence.outcomeRows.map(row => row.evidenceIndex), [2, 3]);
  const wrapped = await collectImportedSelectionEvidence({ po: "<p>PO9: First part</p><p>continued description</p>" }, {
    variables: [{ name: "po", binding: "program_outcomes" }], loops: [],
  });
  assert.deepEqual(wrapped.outcomes, ["PO9: First part continued description"]);
});

test("individual fields clean split-run delimiters and boundary padding but retain internal blank lines", async () => {
  const mapped = await sanitizeMapped({
    value: '<p><br></p><p><strong> </strong><span>:</span><span> </span>First</p><p></p><p>Second</p><p> </p>',
    literal: '<p>: Preserve regional punctuation</p>',
  }, { variables: [
    { name: "value", source: { cellIndex: 1 } },
    { name: "literal", richText: true },
  ], loops: [] });
  assert.match(mapped.value, /First<\/p><p><\/p><p>Second<\/p>$/);
  assert.doesNotMatch(mapped.value, /:/);
  assert.match(mapped.literal, /: Preserve/);
});

test("one destination cell combines names and designations across source cells and paragraphs", async () => {
  const sourceBlocks = [
    { id: "name", kind: "cell", html: "<p><strong>First faculty</strong></p>" },
    { id: "role", kind: "cell", html: "<p>Professor</p>" },
    { id: "other", kind: "paragraph", html: "<p><strong>Second faculty</strong></p>" },
    { id: "other-role", kind: "paragraph", html: "<p>Instructor</p>" },
  ];
  await withModelResponse({ _sourceBlocks: { authors: sourceBlocks.map((block) => block.id) } }, async () => {
    const mapped = await mapImportedTextToContents({ rawText: "Signature source", sourceBlocks,
      structure: { variables: [{ name: "authors", source: { cellIndex: 0 } }], loops: [] } });
    assert.match(mapped.contents.authors, /First faculty[\s\S]*Professor[\s\S]*Second faculty[\s\S]*Instructor/);
  });
});

test("combined source-cell records can populate separate destination rows without losing marks", async () => {
  const { buildImportSourceBlocks, serializeSectionsForLlm } = require("../src/modules/syllabus/import/extractor");
  const sections = [{ type: "table", blockId: "records", fullRows: [["First record\nSecond record"]],
    cellFormats: [[{ runs: [{ text: "First record", bold: true }],
      extraParagraphs: [{ runs: [{ text: "Second record", italic: true }] }] }]] }];
  const sourceBlocks = buildImportSourceBlocks(sections);
  const paragraphs = sourceBlocks.filter((block) => /:p\d+$/.test(block.id));
  assert.equal(paragraphs.length, 2);
  const marked = serializeSectionsForLlm(sections, { includeBlockIds: true });
  for (const paragraph of paragraphs) assert.ok(marked.includes(paragraph.id));
  const mapped = await sanitizeMapped({ records: paragraphs.map((block) => ({
    record: { sourceBlocks: [block.id] },
  })) }, { variables: [], loops: [{ name: "records", fields: [{ name: "record" }] }] }, {
    sourceBlockMap: new Map(sourceBlocks.map((block) => [block.id, block])),
  });
  assert.equal(mapped.records.length, 2);
  assert.match(mapped.records[0].record, /<strong>First record<\/strong>/);
  assert.doesNotMatch(mapped.records[0].record, /Second record/);
  assert.match(mapped.records[1].record, /<em>Second record<\/em>/);
  await assert.rejects(sanitizeMapped({ records: [{ record: { sourceBlocks: ["missing"] } }] },
    { variables: [], loops: [{ name: "records", fields: [{ name: "record" }] }] }), /invalid source paragraph/);
});

test("retries a mapping that returns an empty PO loop when the source has PO labels", async () => {
  const loop = { name: "program_outcomes", fields: [
    { name: "program_outcome", binding: "program_outcomes", valueSource: "program", locked: true },
  ] };
  const sourceBlocks = [
    { id: "po1", kind: "cell", html: "<p><strong>PO1:</strong> First outcome</p>" },
    { id: "po2", kind: "cell", html: "<p><strong>PO2:</strong> Second outcome</p>" },
  ];
  const result = await withModelResponses([
    { program_outcomes: [], _unmapped: [{ heading: "OUTCOME-BASED PROGRAM FRAMEWORK", excerpt: "PO1..." }] },
    { program_outcomes: [
      { program_outcome: { sourceBlocks: ["po1"] } },
      { program_outcome: { sourceBlocks: ["po2"] } },
    ] },
  ], () => mapImportedTextToContents({
    rawText: "PO1: First outcome PO2: Second outcome",
    structure: { variables: [], loops: [loop] },
    sourceBlocks,
  }));
  const rows = result.contents[`${DOC_LOOP_ROWS_PREFIX}program_outcomes`];
  assert.equal(rows.length, 2);
  assert.match(rows[0].program_outcome, /First outcome/);
  assert.match(rows[1].program_outcome, /Second outcome/);
});

test("retries a mapping that omits a labeled course description", async () => {
  const result = await withModelResponses([
    {},
    { overview: "<p>Imported description.</p>" },
  ], () => mapImportedTextToContents({
    rawText: "COURSE DESCRIPTION: Imported description.",
    structure: { variables: [{ name: "overview", binding: "course_description", valueSource: "course" }], loops: [] },
    sourceBlocks: [{ id: "description", kind: "paragraph", html: "<p>Imported description.</p>" }],
  }));
  assert.match(result.contents.overview, /Imported description/);
});

test("locked course fields remain importable and semantic outcome rows survive without PO prefixes", async () => {
  const mapped = await sanitizeMapped(sourceValues, structure);
  assert.equal(mapped.overview, sourceValues.overview);
  assert.equal(mapped.class_meeting, "3");
  assert.equal(mapped.institutional_note, "");
  assert.deepEqual(mapped[`${DOC_LOOP_ROWS_PREFIX}competencies`], sourceValues.competencies);
  const defaults = applyStoredDefaultsToContents(mapped, structure, { overview: "Template sample", institutional_note: "Institutional policy" });
  assert.equal(defaults.overview, sourceValues.overview);
  assert.equal(defaults.institutional_note, "Institutional policy");
  const evidence = await collectImportedSelectionEvidence(mapped, structure);
  assert.deepEqual(evidence.outcomes, ["Evaluate research ethically"]);
  assert.equal(evidence.choices[0].fieldName, "global_priorities");
});

test("source cell references preserve formatting for course fields despite their UI lock", async () => {
  const result = await withModelResponse({ _sourceBlocks: { overview: ["source:r0:c1"] } }, () =>
    mapImportedTextToContents({ rawText: "Imported document", structure, sourceBlocks: [
      { id: "source:r0:c1", kind: "cell", html: sourceValues.overview },
    ] }));
  assert.equal(result.contents.overview, sourceValues.overview);
});

test("section recovery cannot import over locked template regions", async () => {
  const regionStructure = { variables: [
    { name: "institutional_note", label: "Classroom Policies", locked: true, valueSource: "template",
      source: { blockId: "template_heading", endBlockId: "template_end", sectionTitle: "VII. CLASSROOM POLICIES" } },
    { name: "resources", label: "Course Resources",
      source: { blockId: "resources_heading", endBlockId: "resources_end", sectionTitle: "VIII. COURSE RESOURCES" } },
  ], loops: [] };
  const result = await withModelResponse({ institutional_note: "Imported policies",
    _sourceBlocks: { institutional_note: ["policies"] } }, () => mapImportedTextToContents({
    rawText: "Imported document", structure: regionStructure, sourceBlocks: [
      { id: "policy_heading", kind: "paragraph", isSectionHeading: true, html: "<p>VII. CLASSROOM POLICIES</p>" },
      { id: "policies", kind: "paragraph", html: "<p>Imported policies</p>" },
      { id: "resource_heading", kind: "paragraph", isSectionHeading: true, html: "<p>VIII. COURSE RESOURCES</p>" },
      { id: "resources", kind: "paragraph", html: "<p>Imported resources</p>" },
      { id: "next_heading", kind: "paragraph", isSectionHeading: true, html: "<p>IX. SIGNATURES</p>" },
    ],
  }));
  assert.equal(result.contents.institutional_note, "");
  assert.equal(result.contents.resources, "<p>Imported resources</p>");
  const storedPolicy = '<p><strong>Saved institutional policy</strong></p><ol><li>Saved rule</li></ol>';
  const contents = applyStoredDefaultsToContents(result.contents, regionStructure, { institutional_note: storedPolicy });
  assert.equal(contents.institutional_note, storedPolicy);
});

test("stored template locks override incoming values while editable and managed fields retain their values", () => {
  const templateStructure = { variables: [
    { name: "policy", locked: true, valueSource: "template" },
    { name: "legacy_policy", locked: true },
    { name: "empty_policy", locked: true, valueSource: "template" },
    { name: "resources", locked: false, valueSource: "template" },
    { name: "overview", locked: true, valueSource: "course" },
    { name: "selection", locked: true, valueSource: "choice" },
  ], loops: [] };
  const incoming = { policy: "Imported policy", legacy_policy: "Imported legacy policy", empty_policy: "Imported text",
    resources: "Imported resources", overview: "Imported description", selection: "Imported choice" };
  const result = applyStoredDefaultsToContents(incoming, templateStructure, {
    policy: "Saved policy", legacy_policy: "Saved legacy policy", empty_policy: "",
    resources: "Example resources", overview: "Example description", selection: "Example choice",
  });
  assert.deepEqual(result, { ...incoming, policy: "Saved policy", legacy_policy: "Saved legacy policy", empty_policy: "" });
  assert.equal(incoming.policy, "Imported policy");
});

test("locked template tables retain saved rows while partial locks preserve editable imported cells", () => {
  const templateStructure = { variables: [], loops: [
    { name: "policies", locked: true, fields: [{ name: "rule", locked: false }] },
    { name: "requirements", fields: [{ name: "label", locked: true }, { name: "details", locked: false }] },
  ] };
  const result = applyStoredDefaultsToContents({ policies: [{ rule: "Imported rule" }, { rule: "Extra rule" }],
    requirements: [{ label: "Imported label", details: "Imported details" }] }, templateStructure, {
    policies: [{ rule: "Saved rule" }], requirements: [{ label: "Saved label", details: "Example details" }],
  });
  assert.deepEqual(result.policies, [{ rule: "Saved rule" }]);
  assert.deepEqual(result.requirements, [{ label: "Saved label", details: "Imported details" }]);
});

test("creation emphasizes only the cover title, independent of variable names", () => {
  const result = applyCourseMetadataToContents({}, structure, { course: { title: "Research & Computing" } }, { boldCourseTitle: true });
  assert.equal(result.cover_heading, "<p><strong>Research &amp; Computing</strong></p>");
  assert.equal(result.catalog_name, "Research & Computing");
});

test("standards restore catalog metadata and preserve only authored course descriptions across refreshes", () => {
  const contents = { ...sourceValues, _importMeta: { filename: "source.docx" } };
  const options = { structure, contents, context, selectedIds: ["catalog-b"], choiceSelections: { global_priorities: ["SDG4"] },
    courseMetadata: { course: { title: "Current course", classes: [] }, programCourse: {} } };
  const initial = resolveStandardFields(options);
  assert.equal(initial.contents.overview, sourceValues.overview);
  assert.equal(initial.contents.prior_studies, "NONE");
  assert.equal(initial.contents.class_meeting, "0");
  assert.equal(initial.contents.practical_meeting, "0");
  const refreshed = resolveStandardFields({ ...options, contents: initial.contents, previousSnapshot: initial.snapshot });
  assert.equal(refreshed.contents.overview, sourceValues.overview);
  assert.equal(refreshed.contents.prior_studies, "NONE");
  const tampered = resolveStandardFields({ ...options, contents: { ...initial.contents, overview: "Changed locked description", class_meeting: "99" }, previousSnapshot: initial.snapshot });
  assert.equal(tampered.contents.overview, "Changed locked description");
  assert.equal(tampered.contents.class_meeting, "0");
  const catalogUpdated = resolveStandardFields({ ...options, courseMetadata: { course: { title: "Current course", classes: [{ type: "LECTURE", hours: 4 }] }, programCourse: {} } });
  assert.equal(catalogUpdated.contents.class_meeting, "4");
  assert.equal(catalogUpdated.contents.practical_meeting, "0");
});

test("database values replace incorrect imported academic metadata while description prefers the upload", () => {
  const fields = { variables: [
    { name: "subject", binding: "course_code" }, { name: "name", binding: "course_title", source: { cellIndex: 2 } },
    { name: "before", binding: "prerequisites" }, { name: "email", binding: "instructor_email" },
    { name: "text", binding: "course_description" }, { name: "office_hours", binding: "consultation_hours" },
  ], loops: [] };
  const metadata = { course: { courseCode: "DB-101", title: "Catalog title" }, programCourse: {
    prerequisites: "DB-100", corequisites: "DB-102", courseDescription: "Catalog description", instructors: [],
  } };
  const options = { overwriteMetadata: true, preserveDocumentContent: true, boldCourseTitle: true };
  const resolved = applyCourseMetadataToContents({ subject: "WRONG-999", name: "Wrong title", before: "Wrong prerequisite",
    email: "wrong@example.com", text: "<p>Uploaded description.</p>", office_hours: "Friday afternoon" }, fields, metadata, options);
  assert.equal(resolved.subject, "DB-101");
  assert.equal(resolved.name, "Catalog title");
  assert.equal(resolved.before, "DB-100/DB-102");
  assert.equal(resolved.email, "wrong@example.com");
  assert.equal(resolved.text, "<p>Uploaded description.</p>");
  assert.equal(resolved.office_hours, "Friday afternoon");
  const empty = applyCourseMetadataToContents({ text: "<p>&nbsp;</p>" }, fields, metadata, options);
  assert.equal(empty.text, "Catalog description");
});

test("imports do not backfill authored sections from a prior syllabus draft", () => {
  const fields = { variables: [
    { name: "assessment_measures", binding: "user_input" },
    { name: "cqi", binding: "cqi_measures" },
  ], loops: [] };
  const metadata = { course: { title: "Web Systems 3" }, latestContents: {
    assessment_measures: "<p>Prior draft rubric</p>", cqi: "<p>Prior draft CQI</p>",
  } };
  const options = { overwriteMetadata: true, preserveDocumentContent: true };
  const defaultReuse = applyCourseMetadataToContents({}, fields, metadata, options);
  assert.equal(defaultReuse.assessment_measures, "<p>Prior draft rubric</p>");
  assert.equal(defaultReuse.cqi, "<p>Prior draft CQI</p>");
  const importResult = applyCourseMetadataToContents({ assessment_measures: "", cqi: "" }, fields, metadata, {
    ...options, reuseLatestContents: false,
  });
  assert.equal(importResult.assessment_measures, "");
  assert.equal(importResult.cqi, "");
  assert.equal(applyCourseMetadataToContents({ assessment_measures: "<p>Uploaded rubric</p>" }, fields, metadata, {
    ...options, reuseLatestContents: false,
  }).assessment_measures, "<p>Uploaded rubric</p>");
});

test("imported instructor email takes priority and empty email falls back to assigned instructors", () => {
  const fields = { variables: [{ name: "contact", binding: "instructor_email" }], loops: [] };
  const metadata = { programCourse: { instructors: [{ email: "assigned@example.com" }] } };
  const options = { overwriteMetadata: true, preserveDocumentContent: true };
  assert.equal(applyCourseMetadataToContents({ contact: "<p>imported@example.com</p>" }, fields, metadata, options).contact, "<p>imported@example.com</p>");
  assert.equal(applyCourseMetadataToContents({ contact: "<p></p>" }, fields, metadata, options).contact, "assigned@example.com");
  assert.equal(applyCourseMetadataToContents({ contact: "imported@example.com" }, fields, metadata, { overwriteMetadata: true }).contact, "assigned@example.com");
});

test("prerequisite formatting preserves missing sides and uses uppercase NONE", () => {
  const target = { variables: [{ name: "academic_requirements", binding: "prerequisites" }], loops: [] };
  for (const [prerequisites, corequisites, expected] of [
    [null, null, "NONE"],
    [" ", "", "NONE"],
    ["None", "none", "NONE"],
    [null, "CCIT 101, CCIT 102", "NONE/CCIT 101, CCIT 102"],
    ["CCIT 101", null, "CCIT 101/NONE"],
    [" CCIT 101 ,CCIT 102, ", "CCIT 103", "CCIT 101, CCIT 102/CCIT 103"],
    ["NONE", "IT 3110", "NONE/IT 3110"],
  ]) {
    const resolved = applyCourseMetadataToContents({}, target, { programCourse: { prerequisites, corequisites } });
    assert.equal(resolved.academic_requirements, expected);
  }
});

test("catalog matching uses stable IDs and rejects unknown or archived options", async () => {
  const evidence = await collectImportedSelectionEvidence(await sanitizeMapped(sourceValues, structure), structure);
  const valid = { selectedProgramOutcomeIds: ["catalog-b"], choiceSelections: {} };
  const result = await withModelResponse(valid, () => resolveImportedSelections({ evidence, context }));
  assert.deepEqual(result.selectedProgramOutcomeIds, ["catalog-b"]);
  assert.deepEqual(result.choiceSelections, {}, "SDGs are supplied by semantic source mappings, not the outcome matcher");
  for (const invalid of [
    { ...valid, selectedProgramOutcomeIds: ["PO1"] },
    { ...valid, choiceSelections: { global_priorities: ["retired"] } },
    { ...valid, choiceSelections: { renamed_field: ["SDG4"] } },
  ]) {
    await assert.rejects(withModelResponse(invalid, () => resolveImportedSelections({ evidence, context })), /Could not match imported outcomes/);
  }
  await assert.rejects(resolveImportedSelections({ evidence: { outcomes: "not an array", choices: [] }, context }), /selection evidence is invalid/);
});
