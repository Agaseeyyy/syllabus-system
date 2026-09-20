"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const fs = require("fs");
const AdmZip = require("adm-zip");

const {
  buildSlotManifest,
  buildCompilerScript,
  buildVerificationScript,
  compileTemplateDocument,
} = require("../src/modules/templates/builder/template-compiler");

const {
  buildDeclarativeDocbuilderScript,
  buildDocumentWithDocbuilder,
} = require("../src/modules/templates/builder/docbuilder");

test("buildSlotManifest partitions scalars and loops correctly", () => {
  const classification = {
    variables: [
      { name: "title", source: { blockId: "p_1" } },
      { name: "course_code", source: { blockId: "tbl_1", rowIndex: 1, cellIndex: 2 } },
      {
        name: "references",
        richText: true,
        source: { blockId: "p_10", endBlockId: "p_15" },
      },
      {
        name: "rubrics",
        source: {
          blockId: "p_20",
          regionTables: ["tbl_4"],
          replacedParagraphs: ["p_21"],
        },
      },
    ],
    loops: [
      {
        name: "outline",
        source: { tableBlockId: "tbl_2", templateRowIndex: 1 },
        fields: [
          { name: "week", cellIndex: 0 },
          { name: "topic", cellIndex: 1 },
        ],
      },
    ],
    removeBlocks: ["tbl_5"],
    removeBodyIndices: [99],
  };

  const manifest = buildSlotManifest(classification);

  assert.equal(manifest.version, 1);
  assert.equal(manifest.slots.scalars.length, 4);

  const titleSlot = manifest.slots.scalars.find((s) => s.name === "title");
  assert.equal(titleSlot.type, "inlineText");
  assert.equal(titleSlot.tag, "s__title");

  const codeSlot = manifest.slots.scalars.find((s) => s.name === "course_code");
  assert.equal(codeSlot.type, "inlineText");
  assert.equal(codeSlot.tag, "s__course_code");

  const refSlot = manifest.slots.scalars.find((s) => s.name === "references");
  assert.equal(refSlot.type, "blockText");
  assert.equal(refSlot.tag, "s__block_references");

  const rubricSlot = manifest.slots.scalars.find((s) => s.name === "rubrics");
  assert.equal(rubricSlot.type, "blockText");
  assert.equal(rubricSlot.tag, "s__block_rubrics");

  assert.equal(manifest.slots.loops.length, 1);
  const loopSlot = manifest.slots.loops[0];
  assert.equal(loopSlot.name, "outline");
  assert.equal(loopSlot.tag, "s__loop_outline");
  assert.equal(loopSlot.fields.length, 2);
  assert.equal(loopSlot.fields[0].name, "week");
  assert.equal(loopSlot.fields[0].cellIndex, 0);
});

test("buildCompilerScript emits tagging and verification instructions", () => {
  const manifest = {
    version: 1,
    slots: {
      scalars: [
        { name: "title", tag: "s__title", type: "inlineText", source: { blockId: "p_1" } },
        { name: "refs", tag: "s__block_refs", type: "blockText", source: { blockId: "p_5", endBlockId: "p_8" } },
      ],
      loops: [
        { name: "outline", tag: "s__loop_outline", source: { tableBlockId: "tbl_1", templateRowIndex: 0 } },
      ],
    },
    removeBlocks: ["tbl_2", "p_10"],
    removeBodyIndices: [42],
  };

  const script = buildCompilerScript("/tmp/in.docx", "/tmp/out.docx", manifest);

  assert.ok(script.includes("builder.OpenFile"));
  assert.ok(script.includes("tagParagraphInline"));
  assert.ok(script.includes("s__title"));
  assert.ok(script.includes("s__block_refs"));
  assert.ok(script.includes("s__loop_outline"));
  assert.ok(script.includes("ReplaceByElement"));
  assert.ok(script.includes("builder.SaveFile"));
});

test("buildVerificationScript verifies expected tags", () => {
  const script = buildVerificationScript("/tmp/compiled.docx", ["s__title", "s__loop_outline"]);
  assert.ok(script.includes("builder.OpenFile"));
  assert.ok(script.includes("GetContentControlsByTag"));
  assert.ok(script.includes("VERIFY_RESULT:"));
  assert.ok(script.includes("s__title"));
});

test("buildDeclarativeDocbuilderScript handles scalars, blocks, and loop cardinalities", () => {
  const options = {
    slots: {
      scalars: [
        { name: "course_code", tag: "s__course_code", type: "inlineText" },
        { name: "references", tag: "s__block_references", type: "blockText" },
      ],
      loops: [
        {
          name: "outline",
          tag: "s__loop_outline",
          fields: [
            { name: "week", cellIndex: 0 },
            { name: "topics", cellIndex: 1 },
          ],
        },
      ],
    },
    data: {
      course_code: "CS 101",
      references: "<p><strong>Knuth</strong>. <em>TAOCP</em>.</p>",
      outline: [
        { week: "Week 1", topics: "Algorithms" },
        { week: "Week 2", topics: "Data Structures" },
      ],
    },
    defaultFontFamily: "Arial",
  };

  const script = buildDeclarativeDocbuilderScript("/tmp/compiled.docx", "/tmp/filled.docx", options);

  assert.ok(script.includes("builder.OpenFile"));
  assert.ok(script.includes("GetContentControlsByTag"));
  assert.ok(script.includes("s__course_code"));
  assert.ok(script.includes("s__block_references"));
  assert.ok(script.includes("s__loop_outline"));
  assert.ok(script.includes("CS 101"));
  assert.ok(script.includes("Knuth"));
  assert.ok(script.includes("TAOCP"));
  assert.ok(script.includes("Algorithms"));
  assert.ok(script.includes("AddRow"));
  assert.ok(script.includes("builder.SaveFile"));
});

test("end-to-end: compile template and declarative fill on IT-4113", async () => {
  const templatePath = "/home/agaseeyyy/Downloads/IT-4113-Capstone-Project_new-format (1).docx";
  if (!fs.existsSync(templatePath)) return;

  const compiledPath = "/tmp/test-e2e-capstone-compiled.docx";
  const classification = {
    variables: [
      { name: "course_title", source: { blockId: "p_3" } },
      { name: "course_code", source: { blockId: "tbl_1", rowIndex: 3, cellIndex: 2 } },
      {
        name: "suggested_additional_references",
        richText: true,
        source: { blockId: "p_10", endBlockId: "p_31" },
      },
    ],
    loops: [
      {
        name: "course_outline_and_timeframe",
        source: { tableBlockId: "tbl_3", templateRowIndex: 0 },
        fields: [
          { name: "week", cellIndex: 0 },
          { name: "course_content", cellIndex: 1 },
        ],
      },
    ],
  };

  // 1. Compile
  const compileResult = await compileTemplateDocument(templatePath, compiledPath, classification);
  assert.equal(compileResult.compiledPath, compiledPath);
  assert.equal(compileResult.manifest.slots.scalars.length, 3);
  assert.equal(compileResult.manifest.slots.loops.length, 1);

  // Verify customXml manifest exists
  const zip = new AdmZip(compiledPath);
  const customXmlEntry = zip.getEntry("customXml/syllabus-slots.json");
  assert.ok(customXmlEntry, "customXml/syllabus-slots.json must exist in compiled docx");

  // 2. Export / Fill via buildDocumentWithDocbuilder
  const fillData = {
    course_title: "TEST ADVANCED ARCHITECTURE",
    course_code: "TEST-4000",
    suggested_additional_references: "<p><strong>Author</strong>. <em>Book Title</em>. 2026.</p>",
    course_outline_and_timeframe: [
      { week: "Week 1", course_content: "Topic 1: Introduction" },
      { week: "Week 2", course_content: "Topic 2: Advanced Concepts" },
    ],
  };

  const { buffer } = await buildDocumentWithDocbuilder(compiledPath, fillData, {
    slots: compileResult.manifest.slots,
  });

  assert.ok(buffer && buffer.length > 10000);
  const filledZip = new AdmZip(buffer);
  const xml = filledZip.readAsText("word/document.xml");

  assert.ok(xml.includes("TEST ADVANCED ARCHITECTURE"));
  assert.ok(xml.includes("TEST-4000"));
  assert.ok(xml.includes("Author"));
  assert.ok(xml.includes("Topic 1: Introduction"));
  assert.ok(xml.includes("Topic 2: Advanced Concepts"));
});

test("end-to-end: compile template and declarative fill on IT-316 (Rev 2)", async () => {
  const templatePath = "/home/agaseeyyy/Downloads/IT-316-NETWORKING_2-IAN-BENITEZ.docx";
  if (!fs.existsSync(templatePath)) return;

  const compiledPath = "/tmp/test-e2e-rev2-compiled.docx";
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

  // 1. Compile
  const compileResult = await compileTemplateDocument(templatePath, compiledPath, classification);
  assert.equal(compileResult.compiledPath, compiledPath);
  assert.equal(compileResult.manifest.slots.scalars.length, 4);
  assert.equal(compileResult.manifest.slots.loops.length, 1);

  // 2. Export / Fill via buildDocumentWithDocbuilder
  const fillData = {
    course_title: "ADVANCED CLOUD NETWORKING",
    course_code: "IT 450",
    course_name: "ADVANCED ENTERPRISE NETWORKING",
    credits: "4 units",
    teaching_learning_matrix: [
      { week: "Week 1", ilo: "Explain SDN principles", topics: "Software-Defined Networking" },
      { week: "Week 2", ilo: "Configure OpenFlow controllers", topics: "OpenFlow & Mininet" },
    ],
  };

  const { buffer } = await buildDocumentWithDocbuilder(compiledPath, fillData, {
    slots: compileResult.manifest.slots,
  });

  assert.ok(buffer && buffer.length > 10000);
  const filledZip = new AdmZip(buffer);
  const xml = filledZip.readAsText("word/document.xml");

  assert.ok(xml.includes("ADVANCED CLOUD NETWORKING"));
  assert.ok(xml.includes("IT 450"));
  assert.ok(xml.includes("ADVANCED ENTERPRISE NETWORKING"));
  assert.ok(xml.includes("Software-Defined Networking"));
});
