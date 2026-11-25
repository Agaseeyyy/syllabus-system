"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildImportSourceBlocks,
  serializeSectionsForLlm,
} = require("../src/modules/syllabus/import/extractor");

const modelPath = require.resolve("../src/shared/lib/llm-client");
const modelClient = require(modelPath);
require.cache[modelPath].exports = { ...modelClient, getDatabaseConfiguredModel: async () => ({}) };
const { mapImportedTextToContents } = require("../src/modules/syllabus/import/mapper");
require.cache[modelPath].exports = modelClient;

const signatureSections = [{
  id: "tbl_12",
  type: "table",
  fullRows: [["Author\nProfessor", "Reviewer", "Approver"]],
  cellFormats: [[{ runs: [{ text: "Author", bold: true }], extraParagraphs: [{ runs: [{ text: "Professor" }] }] }]],
}];
const signatureVariable = {
  name: "prepared_by",
  label: "Prepared By",
  source: { blockId: "tbl_12", rowIndex: 0, cellIndex: 0, sectionTitle: "Signatures" },
};

async function mapResponse(response, variables, sections = signatureSections) {
  const aiPath = require.resolve("ai");
  const originalAi = require(aiPath);
  require.cache[aiPath].exports = {
    ...originalAi,
    generateText: async () => ({ text: JSON.stringify(response), finishReason: "stop" }),
  };
  try {
    return await mapImportedTextToContents({
      rawText: serializeSectionsForLlm(sections, { includeBlockIds: true }),
      structure: { variables, loops: [] },
      sourceBlocks: buildImportSourceBlocks(sections),
    });
  } finally {
    require.cache[aiPath].exports = originalAi;
  }
}

test("individual source cells expose rich content without the enclosing table", () => {
  const sources = buildImportSourceBlocks(signatureSections);
  const cell = sources.find(source => source.id === "tbl_12:r0:c0");
  assert.equal(cell.kind, "cell");
  assert.match(cell.html, /<strong>Author<\/strong>/);
  assert.match(cell.html, /<p\b[^>]*>Professor<\/p>/);
  assert.doesNotMatch(cell.html, /table|Reviewer|Approver/);
  assert.match(serializeSectionsForLlm(signatureSections, { includeBlockIds: true }), /data-import-cell-id="tbl_12:r0:c0"/);
});

test("signature references preserve only the selected cell and its original formatting", async () => {
  const result = await mapResponse({
    prepared_by: "Author\nProfessor",
    _sourceBlocks: { prepared_by: ["tbl_12:r0:c0"] },
  }, [signatureVariable]);
  assert.match(result.contents.prepared_by, /<strong>Author<\/strong>/);
  assert.doesNotMatch(result.contents.prepared_by, /table|Reviewer|Approver/);
});

test("prepared import references retain every signer across table and paragraph anchors", async () => {
  const sections = [
    ...signatureSections,
    { id: "p_preparer_2_name", type: "paragraph", fullText: "JONATHAN BALBUENA" },
    { id: "p_preparer_2_title", type: "paragraph", fullText: "Instructor" },
    { id: "p_preparer_3_name", type: "paragraph", fullText: "VINCENT CORTEZ, MIT" },
    { id: "p_preparer_3_title", type: "paragraph", fullText: "Instructor" },
  ];
  const result = await mapResponse({
    prepared_by: "IAN BENITEZ\nInstructor\nJONATHAN BALBUENA\nInstructor\nVINCENT CORTEZ, MIT\nInstructor",
    _sourceBlocks: { prepared_by: [
      "tbl_12:r0:c0", "p_preparer_2_name", "p_preparer_2_title",
      "p_preparer_3_name", "p_preparer_3_title",
    ] },
  }, [signatureVariable], sections);

  assert.match(result.contents.prepared_by, /Author/);
  assert.match(result.contents.prepared_by, /JONATHAN BALBUENA/);
  assert.match(result.contents.prepared_by, /VINCENT CORTEZ, MIT/);
  assert.equal((result.contents.prepared_by.match(/Instructor/g) ?? []).length, 2);
  assert.doesNotMatch(result.contents.prepared_by, /Reviewer|Approver/);
});

test("paragraph-only prepared import combines every exact signer block", async () => {
  const sections = [
    { id: "p_name_1", type: "paragraph", fullText: "IAN BENITEZ" },
    { id: "p_title_1", type: "paragraph", fullText: "Instructor" },
    { id: "p_name_2", type: "paragraph", fullText: "JONATHAN BALBUENA" },
    { id: "p_title_2", type: "paragraph", fullText: "Instructor" },
  ];
  const result = await mapResponse({
    prepared_by: "IAN BENITEZ\nInstructor\nJONATHAN BALBUENA\nInstructor",
    _sourceBlocks: { prepared_by: ["p_name_1", "p_title_1", "p_name_2", "p_title_2"] },
  }, [{ name: "prepared_by", label: "Prepared By", richText: true }], sections);

  assert.match(result.contents.prepared_by, /IAN BENITEZ/);
  assert.match(result.contents.prepared_by, /JONATHAN BALBUENA/);
  assert.equal((result.contents.prepared_by.match(/Instructor/g) ?? []).length, 2);
});

test("an enclosing table reference cannot replace a cell variable's extracted fallback", async () => {
  const result = await mapResponse({
    prepared_by: "Author\nProfessor",
    _sourceBlocks: { prepared_by: ["tbl_12"] },
  }, [signatureVariable]);
  assert.equal(result.contents.prepared_by, "Author\nProfessor");
});

test("whole-table fallback values fail instead of corrupting an individual template field", async () => {
  await assert.rejects(mapResponse({
    prepared_by: "<table><tr><td>Author</td><td>Reviewer</td></tr></table>",
    _sourceBlocks: { prepared_by: ["tbl_12"] },
  }, [signatureVariable]), /template expects an individual value/);
});

test("rubric regions retain titles and merged tables but exclude outer section headings", async () => {
  const sections = [
    { id: "p_33", type: "paragraph", fullText: "IX. COURSE ASSESSMENT MEASURES" },
    { id: "p_34", type: "paragraph", fullText: "GRADING RUBRIC FOR THE MIDTERM PROJECT" },
    { id: "tbl_8", type: "table", fullRows: [["Criteria", "Rating"], ["", "5", "4"]], cellTopology: { columns: 3, rows: [[{ column: 0, rowspan: 2, colspan: 1 }, { column: 1, rowspan: 1, colspan: 2 }], [{ column: 0, continuation: true, colspan: 1 }, { column: 1, colspan: 1 }, { column: 2, colspan: 1 }]] } },
  ];
  const variable = { name: "rubrics", label: "IX. COURSE ASSESSMENT MEASURES", richText: true };
  const result = await mapResponse({ _sourceBlocks: { rubrics: ["p_33", "p_34", "tbl_8"] } }, [variable], sections);
  assert.doesNotMatch(result.contents.rubrics, /IX\. COURSE ASSESSMENT MEASURES/);
  assert.match(result.contents.rubrics, /GRADING RUBRIC FOR THE MIDTERM PROJECT/);
  assert.match(result.contents.rubrics, /rowspan="2"/);
  assert.match(result.contents.rubrics, /colspan="2"/);
  assert.equal((result.contents.rubrics.match(/<table\b/g) ?? []).length, 1);
});

test("section headings are removed from generated HTML fallbacks without removing CQI items", async () => {
  const variable = { name: "cqi", label: "Continuous Quality Improvement Measures", source: { endBlockId: "p_48", sectionTitle: "X. CONTINUOUS QUALITY IMPROVEMENT MEASURES" } };
  // The fallback is grounded in the extraction, so the deterministic grounding
  // gate keeps it and this test still exercises heading removal only.
  const cqiSections = [
    { id: "p_x_title", type: "paragraph", fullText: "X. CONTINUOUS QUALITY IMPROVEMENT MEASURES" },
    { id: "p_x_1", type: "paragraph", fullText: "Students shall revise their work." },
    { id: "p_x_2", type: "paragraph", fullText: "Review assessment outcomes." },
  ];
  const result = await mapResponse({
    cqi: "<p><strong>X. CONTINUOUS QUALITY IMPROVEMENT MEASURES</strong></p><p>1. Students shall revise their work.</p><p>2. Review assessment outcomes.</p>",
  }, [variable], cqiSections);
  assert.doesNotMatch(result.contents.cqi, /CONTINUOUS QUALITY/);
  assert.match(result.contents.cqi, /1\. Students shall revise their work/);
  assert.match(result.contents.cqi, /2\. Review assessment outcomes/);
});

test("deterministic mapper 502s expose their actionable message to the API response", async () => {
  const aiPath = require.resolve("ai");
  const originalAi = require(aiPath);
  require.cache[aiPath].exports = {
    ...originalAi,
    streamText: async () => ({ text: "", finishReason: "length" }),
  };
  try {
    // The live IT-316 shape: the mapping JSON outgrew the output cap, and the
    // refusal must reach the import dialog, not be masked as "Internal Server
    // Error" by the error middleware.
    await assert.rejects(mapImportedTextToContents({
      rawText: serializeSectionsForLlm(signatureSections, { includeBlockIds: true }),
      structure: { variables: [signatureVariable], loops: [] },
      sourceBlocks: buildImportSourceBlocks(signatureSections),
      stream: true,
    }), error => {
      assert.equal(error.status, 502);
      assert.equal(error.expose, true);
      assert.equal(error.message, "This template is too large to map in one pass. Trim its fields or split the import.");
      return true;
    });

    require.cache[aiPath].exports.streamText = async () => ({ text: "not json at all", finishReason: "stop" });
    await assert.rejects(mapImportedTextToContents({
      rawText: serializeSectionsForLlm(signatureSections, { includeBlockIds: true }),
      structure: { variables: [signatureVariable], loops: [] },
      sourceBlocks: buildImportSourceBlocks(signatureSections),
      stream: true,
    }), error => {
      assert.equal(error.status, 502);
      assert.equal(error.expose, true);
      assert.equal(error.message, "AI mapping returned an unreadable response. Please retry the import.");
      return true;
    });
  } finally {
    require.cache[aiPath].exports = originalAi;
  }
});
