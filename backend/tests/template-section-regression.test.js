const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const AdmZip = require("adm-zip");
const { groupTabularParagraphs } = require("../src/modules/templates/docx/tabular");
const { normalizeSectionVariableRanges } = require("../src/modules/templates/analysis/derive/structure-phases");
const { extractSemanticStructure } = require("../src/modules/templates/docx/semantic-extractor");
const { compileTemplateDocument } = require("../src/modules/templates/builder/template-compiler");
const { buildDocumentWithDocbuilder } = require("../src/modules/templates/builder/docbuilder");
const { buildPlaceholderContents } = require("../src/modules/templates/utils/build-placeholder-contents");
const { normalizeSignatoryFields } = require("../src/modules/templates/analysis/derive/structure-phases");
const { resolveStandardFields } = require("../src/modules/settings/standard-fields");

test("signature cells combine names and designations under their printed captions", () => {
  const variables = [
    ["sign_off", "sign_off", 0, 4], ["chair", "program_chair_name", 1, 0],
    ["chair_title", "program_chair_designation", 1, 1],
    ["dean", "dean_name", 2, 0], ["dean_title", "dean_designation", 2, 1],
  ].map(([name, binding, cellIndex, paragraphIndex]) => ({
    name, binding, valueSource: binding === "sign_off" ? "user" : "program",
    source: { blockId: "tbl_1", rowIndex: 0, cellIndex, paragraphIndex, sectionTitle: "Signatures" },
  }));
  const structure = { variables, loops: [] };
  normalizeSignatoryFields(structure, { sections: [
    { type: "paragraph", bodyIndex: 10, tabCells: ["Prepared:", "Reviewed:", "Approved:"] },
    { type: "table", blockId: "tbl_1", position: 11 },
  ] });
  assert.deepEqual(structure.variables.map((field) => field.label), ["Prepared:", "Reviewed:", "Approved:"]);
  assert.ok(structure.variables.every((field) => field.richText && field.source.paragraphIndex === undefined));
  const resolved = resolveStandardFields({ structure, contents: {}, selectedIds: [], choiceSelections: {},
    context: { programId: "it", revision: "1", outcomes: [], readiness: [], choiceCatalogs: [], grading: {},
      signatories: { programChair: { name: "Chair & Name", designation: "Program Chair" },
        dean: { name: "Dean Name", designation: "Dean" } } },
  });
  assert.equal(resolved.contents.chair, "<p><strong>Chair &amp; Name</strong></p><p>Program Chair</p>");
  assert.equal(resolved.contents.dean, "<p><strong>Dean Name</strong></p><p>Dean</p>");
});

test("template previews hide managed samples while preserving fixed template content", () => {
  const structure = {
    variables: [
      { name: "title", label: "Course Title", valueSource: "course", locked: true },
      { name: "dean", label: "Approved", valueSource: "program", locked: true },
      { name: "sdg", label: "SDG Focus", valueSource: "choice" },
      { name: "policy", valueSource: "template", locked: true },
    ],
    loops: [
      { name: "outcomes", valueSource: "program", fields: [{ name: "po", label: "Program Outcome", locked: true }] },
      { name: "grades", fields: [{ name: "percentage", label: "Percentage", valueSource: "grading", locked: true }] },
      { name: "grading", binding: "grading_system", valueSource: "grading", source: { tableBlockId: "tbl_2" },
        fields: [
          { name: "criteria", label: "Criteria", binding: "grading_criteria" },
          { name: "grade_source", label: "Grade Source", binding: "grading_description" },
          { name: "percentage", label: "Percentage", binding: "grading_percentage" },
        ],
        templateRows: [
          { criteria: "Class Standing (Attendance, exercises, participation)", grade_source: "Sample grade source text", percentage: "50%" },
          { criteria: "TOTAL", grade_source: "", percentage: "100%" },
        ],
        gradingRowBindings: ["classStanding", "total"],
      },
    ],
  };
  const contents = buildPlaceholderContents(structure, {
    title: "Uploaded course", dean: "Uploaded dean", sdg: "Sample SDG", policy: "Fixed policy",
    outcomes: [{ po: "Sample PO" }], grades: [{ percentage: "40%" }],
  });
  assert.equal(contents.title, "[COURSE TITLE]");
  assert.equal(contents.dean, "[APPROVED]");
  assert.equal(contents.sdg, "[SDG FOCUS]");
  assert.equal(contents.policy, "Fixed policy");
  assert.ok(contents.outcomes.every((row) => row.po === "[PROGRAM OUTCOME]"));
  assert.ok(contents.grades.every((row) => row.percentage === "[PERCENTAGE]"));
  assert.deepEqual(contents.grading, [
    { criteria: "<strong>Class Standing</strong> ([DESCRIPTION])", grade_source: "[GRADE SOURCE]", percentage: "[CLASS STANDING PERCENTAGE]" },
    { criteria: "<strong>TOTAL</strong>", grade_source: "", percentage: "[TOTAL PERCENTAGE]" },
  ]);
  assert.ok(!JSON.stringify(contents.grading).includes("Sample grade source text"));
});

test("tab-separated lists remain paragraphs while numbered metadata remains a grid", () => {
  const sections = [
    { type: "paragraph", blockId: "p_1", bodyIndex: 1, tabCells: ["•", "Reference one"], numbered: true },
    { type: "paragraph", blockId: "p_2", bodyIndex: 2, tabCells: ["•", "Reference two"], numbered: true },
    { type: "paragraph", blockId: "p_3", bodyIndex: 3, tabCells: ["1.", "Policy one"] },
    { type: "paragraph", blockId: "p_4", bodyIndex: 4, tabCells: ["2.", "Policy two"] },
    { type: "paragraph", blockId: "p_5", bodyIndex: 5, tabCells: ["A.", "Course code", ": IT316"], numbered: true, list: { markerLength: 3 } },
    { type: "paragraph", blockId: "p_6", bodyIndex: 6, tabCells: ["B.", "Course title", ": Networking"], numbered: true, list: { markerLength: 3 } },
  ];
  const result = groupTabularParagraphs(sections);
  assert.deepEqual(result.slice(0, 4).map((section) => section.blockId), ["p_1", "p_2", "p_3", "p_4"]);
  assert.equal(result[4].synthetic, true);
  assert.deepEqual(result[4].sourceChildNumberingOffsets, [1, 1]);
});

test("a section field preserves its heading and replaces the whole body before signature captions", () => {
  const sections = [
    { type: "paragraph", blockId: "p_1", bodyIndex: 0, fullText: "X. FUTURE COURSE POLICY" },
    { type: "paragraph", blockId: "p_2", bodyIndex: 1, fullText: "First sample policy" },
    { type: "paragraph", blockId: "p_3", bodyIndex: 2, fullText: "Last sample policy" },
    { type: "paragraph", blockId: "p_4", bodyIndex: 3, tabCells: ["Prepared:", "Reviewed:", "Approved:"] },
  ];
  const mapping = { variables: [{ name: "policy", label: "Future Course Policy", source: { blockId: "p_1" } }] };
  normalizeSectionVariableRanges(mapping, { sections });
  assert.equal(mapping.variables[0].source.blockId, "p_1");
  assert.equal(mapping.variables[0].source.endBlockId, "p_3");
  assert.deepEqual(mapping.variables[0].source.replacedParagraphs, ["p_2", "p_3"]);
  sections[3] = { type: "table", blockId: "stbl_1", synthetic: true,
    fullRows: [["Prepared:", "Reviewed:", "Approved:"]] };
  const gridMapping = { variables: [{ name: "policy", label: "Future Course Policy", source: { blockId: "p_1" } }] };
  normalizeSectionVariableRanges(gridMapping, { sections });
  assert.equal(gridMapping.variables[0].source.endBlockId, "p_3");
});

for (const [format, envName] of [["old", "TEMPLATE_OLD_FIXTURE"], ["new", "TEMPLATE_NEW_FIXTURE"]]) {
  test(`${format} DOCX extracts, compiles metadata and section bodies, fills, and reopens`, {
    skip: !process.env[envName], timeout: 90_000,
  }, async () => {
    const source = process.env[envName];
    const original = await fs.readFile(source);
    const semantic = await extractSemanticStructure(source);
    const headingText = format === "old" ? "Classroom Policies" : "Continuous Quality Improvement Measures";
    const heading = semantic.sections.find((section) => section.type === "paragraph" &&
      section.fullText?.toLowerCase().includes(headingText.toLowerCase()));
    assert.ok(heading);
    const metadata = semantic.sections.find((section) => section.type === "table" &&
      section.fullRows?.some((row) => row.some((cell) => /COURSE CODE/i.test(cell))));
    assert.ok(metadata);
    const rowIndex = metadata.fullRows.findIndex((row) => row.some((cell) => /COURSE CODE/i.test(cell)));
    const valueIndex = metadata.fullRows[rowIndex].findLastIndex((cell) => String(cell).trim());
    const mapping = { variables: [
      { name: "course_code", source: { blockId: metadata.blockId, rowIndex, cellIndex: valueIndex } },
      { name: "policy", label: headingText, source: { blockId: heading.blockId } },
    ], loops: [] };
    const references = semantic.sections.find((section) => section.type === "paragraph" &&
      /^(?:VI\.\s*SUGGESTED ADDITIONAL REFERENCES|B\.\s*REFERENCES)/i.test(section.fullText ?? ""));
    assert.ok(references);
    mapping.variables.push({ name: "references", label: format === "old" ? "References" : "Suggested Additional References", source: { blockId: references.blockId } });
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "template-sections-"));
    try {
      const compiled = await compileTemplateDocument(source, path.join(directory, "compiled.docx"), mapping);
      assert.ok(Number.isInteger(mapping.breakBeforeBodyIndex), "course information ends at a real page boundary");
      const { buffer } = await buildDocumentWithDocbuilder(compiled.compiledPath, {
        ...mapping, compiled: true, slots: compiled.manifest.slots,
      }, { course_code: "TEST-CODE-316", policy: "Replacement policy", references: "Replacement references" });
      const xml = new AdmZip(buffer).readAsText("word/document.xml");
      assert.match(xml, /<w:pageBreakBefore(?:\s[^>]*)?\/>/);
      const text = [...xml.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/gs)].map((match) => match[1]).join("");
      assert.ok(text.includes(headingText.toUpperCase()));
      assert.ok(/COURSE CODE/i.test(text));
      assert.ok(text.includes("TEST-CODE-316"));
      assert.equal(text.split("Replacement policy").length - 1, 1);
      assert.equal(text.split("Replacement references").length - 1, 1);
      assert.ok(!text.includes(format === "old" ? "Students of this course are expected" : "Capstone subject adviser"));
      assert.ok(!text.includes(format === "old" ? "Crystal Panek" : "EndNote"));
      const filledPath = path.join(directory, "filled.docx");
      await fs.writeFile(filledPath, buffer);
      await extractSemanticStructure(filledPath);
      assert.deepEqual(await fs.readFile(source), original, "extraction must leave the uploaded DOCX unchanged");
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });
}
