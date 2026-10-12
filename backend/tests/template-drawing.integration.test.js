const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { extractSemanticStructure } = require("../src/modules/templates/docx/semantic-extractor");
const { compileTemplateDocument } = require("../src/modules/templates/builder/template-compiler");
const { buildDocumentWithDocbuilder } = require("../src/modules/templates/builder/docbuilder");
const { convertDocxBufferToPdf } = require("../src/shared/lib/document-converter");
const AdmZip = require("adm-zip");

test("real grading table and computation drawing compile, fill, reopen, and render", {
  skip: !process.env.TEMPLATE_DRAWING_FIXTURE,
  timeout: 90_000,
}, async () => {
  const directory = process.env.TEMPLATE_DRAWING_ARTIFACT_DIR ?? await fs.mkdtemp(path.join(os.tmpdir(), "managed-grading-"));
  await fs.mkdir(directory, { recursive: true });
  try {
    const semantic = await extractSemanticStructure(process.env.TEMPLATE_DRAWING_FIXTURE);
    const start = semantic.sections.find((section) => section.inShape && /^COMPUTATION/.test(section.fullText));
    assert.ok(start, "computation drawing was not extracted");
    const paragraphs = semantic.sections.filter((section) => section.drawingIndex === start.drawingIndex);
    const grading = semantic.sections.find((section) => section.type === "table" && section.fullRows[0]?.some((cell) => cell === "Percentage"));
    assert.ok(grading, "grading table was not extracted");
    const mapping = {
      variables: [{ name: "computation", binding: "grading_computation", valueSource: "grading", richText: true, source: {
        blockId: start.blockId, drawingIndex: start.drawingIndex,
        drawingParagraphIndex: start.drawingParagraphIndex,
        drawingEndParagraphIndex: paragraphs.at(-1).drawingParagraphIndex,
      } }, { name: "sdgs", binding: "sdg_focus", valueSource: "choice", choiceCatalogKey: "sdg", required: true, source: { blockId: "tbl_1", rowIndex: 6, cellIndex: 2 } },
      ...[
        ["chair_name", "program_chair_name", 1, 0], ["chair_designation", "program_chair_designation", 1, 1],
        ["dean_name", "dean_name", 2, 0], ["dean_designation", "dean_designation", 2, 1],
      ].map(([name, binding, cellIndex, paragraphIndex]) => ({ name, binding, valueSource: "program", source: { blockId: "tbl_8", rowIndex: 1, cellIndex, paragraphIndex } }))],
      loops: [{ name: "grading", binding: "grading_system", valueSource: "grading", source: { tableBlockId: grading.blockId, templateRowIndex: 1 }, fields: [
        { name: "criteria", cellIndex: 0, locked: true }, { name: "percentage", cellIndex: 1, locked: true },
      ] }, { name: "outcomes", binding: "program_outcomes", valueSource: "program", source: { tableBlockId: "tbl_2", templateRowIndex: 0, rowSpan: 5 }, protectedColIndices: [0, 2], fields: [
        { name: "po", binding: "program_outcomes", valueSource: "program", cellIndex: 1, locked: true },
        { name: "pi", binding: "program_indicators", valueSource: "program", cellIndex: 3, locked: true },
      ] }],
    };
    const compiled = await compileTemplateDocument(process.env.TEMPLATE_DRAWING_FIXTURE, path.join(directory, "compiled.docx"), mapping);
    await fs.writeFile(path.join(directory, "classification.json"), JSON.stringify(mapping, null, 2));
    await fs.writeFile(path.join(directory, "structure.json"), JSON.stringify({ ...mapping, slots: compiled.manifest.slots, compiled: true }, null, 2));
    for (const [kind, standing, examination, project] of [["non-lab", 50, 30, 20], ["lab", 40, 30, 30]]) {
      const computation = `<p><strong>COMPUTATION FOR MIDTERM GRADE</strong></p><p>Midterm Grade = Class Standing (${(standing / 100).toFixed(2)}) + Midterm Exam (${(examination / 100).toFixed(2)}) + Project (${(project / 100).toFixed(2)})</p><p><strong>COMPUTATION FOR TENTATIVE FINAL GRADE</strong></p><p>Tentative Final Grade = Class Standing (${(standing / 100).toFixed(2)}) + Final Exam (${(examination / 100).toFixed(2)}) + Project (${(project / 100).toFixed(2)})</p><p>Final Grade = (Midterm Grade + Tentative Final Grade) / 2</p><p>Passing grade: 75%</p>`;
      const { buffer } = await buildDocumentWithDocbuilder(compiled.compiledPath, { ...mapping, slots: compiled.manifest.slots, compiled: true }, {
        computation,
        sdgs: "SDG 4: Quality Education; SDG 9: Industry, Innovation and Infrastructure",
        chair_name: "TEST PROGRAM CHAIR", chair_designation: "Program Chair, Test Program",
        dean_name: "TEST DEAN", dean_designation: "Dean, Test College",
        outcomes: [
          { po: "PO1: Analyze computing problems.", pi: "PI 1.1: Identify requirements.\nPI 1.2: Compare solutions." },
          { po: "PO2: Communicate solutions.", pi: "PI 2.1: Document results." },
        ],
        grading: [
          { criteria: "Class Standing", percentage: `${standing}%` },
          { criteria: "Examination", percentage: `${examination}%` },
          { criteria: "Project", percentage: `${project}%` },
          { criteria: "TOTAL", percentage: "100%" },
        ],
      });
      const docxPath = path.join(directory, `${kind}.docx`);
      await fs.writeFile(docxPath, buffer);
      const originalXml = new AdmZip(process.env.TEMPLATE_DRAWING_FIXTURE).readAsText("word/document.xml");
      const actualXml = new AdmZip(buffer).readAsText("word/document.xml");
      assert.equal((actualXml.match(/<w:drawing>/g) ?? []).length, (originalXml.match(/<w:drawing>/g) ?? []).length, "unrelated drawings must remain");
      const reopened = await extractSemanticStructure(docxPath);
      const actualFormula = reopened.sections.filter((section) => section.inShape && section.drawingIndex === start.drawingIndex).map((section) => section.fullText).join("\n");
      assert.match(actualFormula, new RegExp(`Class Standing \\(${(standing / 100).toFixed(2).replace(".", "\\.")}\\)`));
      const table = reopened.sections.find((section) => section.type === "table" && section.fullRows[0]?.some((cell) => cell === "Percentage"));
      assert.deepEqual(table.fullRows.slice(1).map((row) => row[1]), [`${standing}%`, `${examination}%`, `${project}%`, "100%"]);
      assert.ok(!actualFormula.includes("{{"));
      const outcomes = reopened.sections.find((section) => section.blockId === "tbl_2");
      assert.equal(outcomes.fullRows[0][0], "Program Outcomes");
      assert.equal(outcomes.fullRows[0][2], "Program Indicators");
      assert.match(outcomes.fullRows[0][1], /PO1: Analyze computing problems/);
      assert.match(outcomes.fullRows[0][3], /PI 1.2: Compare solutions/);
      assert.deepEqual(outcomes.fullRows.slice(2), semantic.sections.find((section) => section.blockId === "tbl_2").fullRows.slice(5), "course outcomes and indicators must remain writable and untouched");
      const signatures = reopened.sections.find((section) => section.blockId === "tbl_8");
      assert.equal(signatures.fullRows[1][1], "TEST PROGRAM CHAIR\nProgram Chair, Test Program");
      assert.equal(signatures.fullRows[1][2], "TEST DEAN\nDean, Test College");
      assert.equal(reopened.sections.find((section) => section.blockId === "tbl_1").fullRows[6][2], "SDG 4: Quality Education; SDG 9: Industry, Innovation and Infrastructure");
      const pdf = await convertDocxBufferToPdf(buffer);
      assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
      await fs.writeFile(path.join(directory, `${kind}.pdf`), pdf);
    }
  } finally {
    if (!process.env.TEMPLATE_DRAWING_ARTIFACT_DIR) await fs.rm(directory, { recursive: true, force: true });
  }
});
