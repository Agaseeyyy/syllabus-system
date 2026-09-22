"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const fs = require("fs");
const AdmZip = require("adm-zip");
const { execSync } = require("child_process");

const {
  compileTemplateDocument,
} = require("../src/modules/templates/builder/template-compiler");

const {
  buildDocumentWithDocbuilder,
} = require("../src/modules/templates/builder/docbuilder");

const { convertDocxBufferToPdf } = require("../src/shared/lib/document-converter");

const REV4_PATH = "/home/agaseeyyy/Downloads/IT-4113-Capstone-Project_new-format (1).docx";
const REV2_PATH = "/home/agaseeyyy/Downloads/IT-316-NETWORKING_2-IAN-BENITEZ.docx";

test("Benchmark 1: 100-tab Rev 2 field/token and tabular cell replacement", async (t) => {
  if (!fs.existsSync(REV2_PATH)) {
    t.skip("Rev 2 DOCX file not found");
    return;
  }

  const compiledPath = "/tmp/benchmark-rev2-compiled.docx";
  const classification = {
    variables: [
      { name: "course_title", source: { blockId: "p_3", bodyIndex: 8 } },
      { name: "course_code", source: { blockId: "stbl_1", bodyIndex: 15 } },
      { name: "course_name", source: { blockId: "stbl_1", bodyIndex: 16 } },
      { name: "credits", source: { blockId: "stbl_1", bodyIndex: 17 } },
    ],
    loops: [
      {
        name: "teaching_learning_matrix",
        source: { tableBlockId: "tbl_2", templateRowIndex: 1 },
        fields: [
          { name: "week", cellIndex: 0 },
          { name: "ilo", cellIndex: 1 },
          { name: "topics", cellIndex: 2 },
        ],
      },
    ],
  };

  await compileTemplateDocument(REV2_PATH, compiledPath, classification);

  const fillData = {
    course_title: "BENCHMARK REV2 TITLE",
    course_code: "IT 316-TAB",
    course_name: "NETWORKING 2 WITH TABS",
    credits: "3 UNITS",
    teaching_learning_matrix: [
      { week: "W1", ilo: "ILO 1", topics: "Topic 1" },
    ],
  };

  const { buffer } = await buildDocumentWithDocbuilder(compiledPath, fillData);
  assert.ok(buffer.length > 5000, "Buffer should be valid DOCX");

  const zip = new AdmZip(buffer);
  const xml = zip.readAsText("word/document.xml");
  assert.ok(xml.includes("BENCHMARK REV2 TITLE"));
  assert.ok(xml.includes("IT 316-TAB"));
  assert.ok(xml.includes("NETWORKING 2 WITH TABS"));
});

test("Benchmark 2 & 5: Loop cardinalities - 0 rows, 1 row, and multiple rows on IT-4113", async (t) => {
  if (!fs.existsSync(REV4_PATH)) {
    t.skip("Rev 4 DOCX file not found");
    return;
  }

  const compiledPath = "/tmp/benchmark-cardinality-compiled.docx";
  const classification = {
    variables: [
      { name: "course_title", source: { blockId: "p_3" } },
    ],
    loops: [
      {
        name: "course_outline",
        source: { tableBlockId: "tbl_3", templateRowIndex: 0 },
        fields: [
          { name: "week", cellIndex: 0 },
          { name: "course_content", cellIndex: 1 },
        ],
      },
    ],
  };

  await compileTemplateDocument(REV4_PATH, compiledPath, classification);

  // Case A: 0 rows (row must be removed without error)
  const resZero = await buildDocumentWithDocbuilder(compiledPath, {
    course_title: "ZERO ROWS TEST",
    course_outline: [],
  });
  assert.ok(resZero.buffer.length > 5000);
  const zipZero = new AdmZip(resZero.buffer);
  const xmlZero = zipZero.readAsText("word/document.xml");
  assert.ok(xmlZero.includes("ZERO ROWS TEST"));

  // Case B: 1 row (fills in place)
  const resOne = await buildDocumentWithDocbuilder(compiledPath, {
    course_title: "ONE ROW TEST",
    course_outline: [
      { week: "Week 1", course_content: "Single Unique Topic" },
    ],
  });
  const zipOne = new AdmZip(resOne.buffer);
  const xmlOne = zipOne.readAsText("word/document.xml");
  assert.ok(xmlOne.includes("Single Unique Topic"));

  // Case C: 4 rows (cloning)
  const resMulti = await buildDocumentWithDocbuilder(compiledPath, {
    course_title: "MULTI ROW TEST",
    course_outline: [
      { week: "Week 1", course_content: "Topic Alpha" },
      { week: "Week 2", course_content: "Topic Beta" },
      { week: "Week 3", course_content: "Topic Gamma" },
      { week: "Week 4", course_content: "Topic Delta" },
    ],
  });
  const zipMulti = new AdmZip(resMulti.buffer);
  const xmlMulti = zipMulti.readAsText("word/document.xml");
  assert.ok(xmlMulti.includes("Topic Alpha"));
  assert.ok(xmlMulti.includes("Topic Beta"));
  assert.ok(xmlMulti.includes("Topic Gamma"));
  assert.ok(xmlMulti.includes("Topic Delta"));
});

test("Benchmark 3 & 4: Multi-paragraph section and rich-text replacement", async (t) => {
  if (!fs.existsSync(REV4_PATH)) {
    t.skip("Rev 4 DOCX file not found");
    return;
  }

  const compiledPath = "/tmp/benchmark-rich-compiled.docx";
  const classification = {
    variables: [
      {
        name: "suggested_additional_references",
        richText: true,
        source: { blockId: "p_10", endBlockId: "p_31" },
      },
    ],
    loops: [],
  };

  await compileTemplateDocument(REV4_PATH, compiledPath, classification);

  const richHtml = `
    <p><strong>Deitel, P.</strong> &amp; <em>Deitel, H.</em> (2024). Java How to Program. Pearson.</p>
    <p><strong>Sommerville, I.</strong> (2025). <u>Software Engineering</u>, 11th Edition.</p>
    <p>Pressman, R. (2023). Software Engineering: A Practitioner's Approach. McGraw-Hill.</p>
  `;

  const { buffer } = await buildDocumentWithDocbuilder(compiledPath, {
    suggested_additional_references: richHtml,
  });

  assert.ok(buffer.length > 5000);
  const zip = new AdmZip(buffer);
  const xml = zip.readAsText("word/document.xml");
  assert.ok(xml.includes("Deitel, P."));
  assert.ok(xml.includes("Java How to Program"));
  assert.ok(xml.includes("Sommerville, I."));
  assert.ok(xml.includes("Software Engineering"));
  assert.ok(xml.includes("Pressman, R."));

  // Convert to PDF via x2t and verify conversion
  const pdfBuffer = await convertDocxBufferToPdf(buffer);
  assert.ok(pdfBuffer.length > 10000, "PDF should be generated via x2t");
});
