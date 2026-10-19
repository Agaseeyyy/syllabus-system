"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const fs = require("fs");
const AdmZip = require("adm-zip");

const {
  buildSlotManifest,
  buildCompilerArgument,
  buildVerifyArgument,
  compileTemplateDocument,
} = require("../src/modules/templates/builder/template-compiler");
const { attachSyntheticCellBodyIndices } = require("../src/modules/templates/analysis/derive/structure-phases");

const {
  buildFillArgument,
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

test("Prepared continuation cells compile as internal empty slots at exact synthetic grid rows", () => {
  const continuation = { blockId: "stbl_2", rowIndex: 2, cellIndex: 0 };
  const classification = { variables: [{
      name: "prepared_by",
      binding: "sign_off",
      richText: true,
      source: {
        blockId: "stbl_2", rowIndex: 1, cellIndex: 0, bodyIndex: 101,
        preparedContinuationSources: [continuation],
      },
    }] };
  attachSyntheticCellBodyIndices(classification, { sections: [{
    blockId: "stbl_2",
    synthetic: true,
    sourceChildBodyIndices: [100, 101, 102],
    sourceChildNumberingOffsets: [0, 0, 0],
    sourceChildContinuations: [[], [], []],
  }] });
  assert.equal(continuation.bodyIndex, 102);
  const manifest = buildSlotManifest(classification);

  assert.deepEqual(manifest.slots.scalars.map((scalar) => scalar.name), ["prepared_by", "__prepared_by_prepared_cleanup_1"]);
  const cleanup = manifest.slots.scalars[1];
  assert.equal(cleanup.cleanupOnly, true);
  assert.deepEqual(cleanup.source, continuation);
  const argument = buildCompilerArgument("source.docx", "compiled.docx", manifest);
  assert.deepEqual(argument.paragraphScalars, [
    { targetKind: "body", targetIndex: 101, mode: "tabular", cellSlots: [{ cellIndex: 0, tag: "s__prepared_by" }] },
    { targetKind: "body", targetIndex: 102, mode: "tabular", cellSlots: [{ cellIndex: 0, tag: "s____prepared_by_prepared_cleanup_1" }] },
  ]);
  assert.deepEqual(manifest.slots.scalars.map((scalar) => scalar.tag), ["s__prepared_by", "s____prepared_by_prepared_cleanup_1"]);

  const fill = buildFillArgument("compiled.docx", "filled.docx", {
    slots: manifest.slots,
    data: { prepared_by: "Imported signer details" },
  });
  assert.equal(fill.scalars[0].runs[0].text, "Imported signer details");
  assert.equal(fill.scalars[1].runs[0].text, "");
});

test("buildCompilerArgument resolves slot geometry into a pure data payload", () => {
  const manifest = {
    version: 1,
    slots: {
      scalars: [
        { name: "title", tag: "s__title", type: "inlineText", source: { blockId: "p_1" } },
        { name: "refs", tag: "s__block_refs", type: "blockText", source: { blockId: "p_5", endBlockId: "p_8" } },
      ],
      loops: [
        // rowBounds is buildSlotManifest's work (loopRowBounds); the compiler
        // skips loops without it, so the fixture must carry what the pipeline ships.
        { name: "outline", tag: "s__loop_outline", source: { tableBlockId: "tbl_1", templateRowIndex: 0 }, rowBounds: { startRow: 0, endExclusive: null } },
      ],
    },
    removeBlocks: ["tbl_2", "p_10"],
    removeBodyIndices: [42],
  };

  const argument = buildCompilerArgument("/tmp/in.docx", "/tmp/out.docx", manifest);

  assert.equal(argument.sourcePath, "/tmp/in.docx");
  assert.equal(argument.outputPath, "/tmp/out.docx");
  assert.deepEqual(argument.loops, [
    { tag: "s__loop_outline", tblIdx: 0, startRow: 0, preserveRows: false, dropFrom: null, fieldCells: [] },
  ]);
  // Block ids are 1-based in the classifier, 0-based for the builder (tableBlockIndex/paragraphBlockIndex).
  assert.deepEqual(argument.blockScalars, [
    { tag: "s__block_refs", initText: "{{refs}}", startIdx: 4, endIdx: 7, regionTables: [], keepAnchor: false },
  ]);
  assert.deepEqual(argument.paragraphScalars, [
    { targetKind: "block", targetIndex: 0, mode: "inline", tag: "s__title" },
  ]);
  assert.deepEqual(argument.removeTables, [1]);
  assert.deepEqual(argument.removeParagraphs, [9]);
  assert.deepEqual(argument.removeBody, [42]);
  assert.deepEqual(argument.continuationBody, []);

  // The lifecycle and tagging helpers live in the shipped static program.
  const script = fs.readFileSync(
    path.join(__dirname, "..", "src", "modules", "templates", "builder", "scripts", "compile-slots.script.js"),
    "utf8",
  );
  assert.ok(script.includes("builderJS.OpenFile"));
  assert.ok(script.includes("function tagParagraphInline"));
  assert.ok(script.includes("ReplaceByElement"));
  assert.ok(script.includes("builderJS.SaveFile"));
});

test("calendar requirements preserve source rows and carry exact merged period geometry", () => {
  const classification = {
    variables: [],
    loops: [{
      name: "requirements",
      binding: "course_requirements",
      valueSource: "calendar",
      source: { tableBlockId: "tbl_3", templateRowIndex: 1, rowSpan: 6 },
      templateRows: Array.from({ length: 6 }, () => ({ period: "", timeframe: "" })),
      requirementPeriodContinuations: [false, true, true, false, true, true],
      fields: [{ name: "period", binding: "requirement_period", cellIndex: 0 }],
    }],
  };
  const manifest = buildSlotManifest(classification);
  const loop = manifest.slots.loops[0];
  assert.equal(loop.preserveRows, true);
  assert.deepEqual(loop.requirementPeriodContinuations, [false, true, true, false, true, true]);
  assert.equal(buildCompilerArgument("source.docx", "compiled.docx", manifest).loops[0].preserveRows, true);
});

test("buildVerifyArgument carries the expected tags to the static verifier", () => {
  assert.deepEqual(
    buildVerifyArgument("/tmp/compiled.docx", ["s__title", "s__loop_outline"]),
    { compiledPath: "/tmp/compiled.docx", expectedTags: ["s__title", "s__loop_outline"] },
  );
  const script = fs.readFileSync(
    path.join(__dirname, "..", "src", "modules", "templates", "builder", "scripts", "verify-tags.script.js"),
    "utf8",
  );
  assert.ok(script.includes("GetContentControlsByTag"));
  assert.ok(script.includes("VERIFY_RESULT:"));
});

test("buildFillArgument handles scalars, blocks, and loop cardinalities", () => {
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

  const argument = buildFillArgument("/tmp/compiled.docx", "/tmp/filled.docx", options);

  assert.equal(argument.templatePath, "/tmp/compiled.docx");
  assert.equal(argument.outputPath, "/tmp/filled.docx");
  assert.equal(argument.defaultFontFamily, "Arial");
  assert.equal(argument.scalars.length, 2);
  assert.equal(argument.scalars[0].kind, "inline");
  assert.equal(argument.scalars[0].tag, "s__course_code");
  assert.deepEqual(argument.scalars[0].runs, [{ text: "CS 101" }]);
  assert.equal(argument.scalars[1].kind, "block");
  assert.equal(argument.scalars[1].tag, "s__block_references");
  assert.equal(argument.loops.length, 1);
  assert.equal(argument.loops[0].tag, "s__loop_outline");
  assert.equal(argument.loops[0].rows.length, 2);
  assert.deepEqual(
    argument.loops[0].rows.map((row) => row.cells.map((cell) => cell.paragraphs[0].runs[0].text)),
    [
      ["Week 1", "Algorithms"],
      ["Week 2", "Data Structures"],
    ],
  );
  const json = JSON.stringify(argument);
  assert.ok(json.includes("Knuth") && json.includes("TAOCP"), "block rich text parsed into the plan");
  assert.ok(!json.includes("<p>") && !json.includes("<em>"), "raw markup never reaches the fill plan");
});

test("fill plan skips only merged requirement period cells and retains per-row timeframes", () => {
  const argument = buildFillArgument("compiled.docx", "filled.docx", {
    slots: { scalars: [], loops: [{
      name: "requirements",
      binding: "course_requirements",
      preserveRows: true,
      requirementPeriodContinuations: [false, true, false],
      fields: [
        { name: "period", binding: "requirement_period", cellIndex: 0 },
        { name: "task", binding: "requirement_tasks", cellIndex: 1 },
        { name: "timeframe", binding: "requirement_timeframe", cellIndex: 2 },
      ],
    }] },
    data: { requirements: [
      { period: "Midterm", task: "Project", timeframe: "Week 7-9" },
      { period: "Midterm", task: "Deliverables", timeframe: "Week 2-9" },
      { period: "Final", task: "Project 2", timeframe: "Week 17-18" },
    ] },
    structureLoops: [],
  });
  const rows = argument.loops[0].rows;
  assert.deepEqual(rows.map(row => row.cells.map(cell => cell.colIdx)), [[0, 1, 2], [1, 2], [0, 1, 2]]);
  assert.deepEqual(rows.map(row => row.cells.find(cell => cell.colIdx === 2).paragraphs[0].runs[0].text), [
    "Week 7-9", "Week 2-9", "Week 17-18",
  ]);
});

test("template compilation retains saved field and column alignment defaults", () => {
  const { generateTaggedStructure } = require("../src/modules/templates/template-compile.service");
  const classification = generateTaggedStructure({
    variables: [{ name: "custom_title", defaultAlignment: "center", source: { blockId: "p_1" } }],
    loops: [{ name: "custom_table", source: { tableBlockId: "tbl_1", templateRowIndex: 1 },
      fields: [{ name: "custom_column", cellIndex: 0, defaultAlignment: "left" }] }],
  });
  const manifest = buildSlotManifest(classification);
  assert.equal(classification.variables[0].defaultAlignment, "center");
  assert.equal(classification.loops[0].fields[0].defaultAlignment, "left");
  assert.equal(manifest.slots.scalars[0].defaultAlignment, "center");
  assert.equal(manifest.slots.loops[0].fields[0].defaultAlignment, "left");
});

test("fill uses configured column alignment with legacy slots and preserves authored alignment", () => {
  const argument = buildFillArgument("/tmp/template.docx", "/tmp/filled.docx", {
    slots: { scalars: [], loops: [{ name: "renamed_table", fields: [{ name: "arbitrary_column", cellIndex: 0 }] }] },
    structureLoops: [{ name: "renamed_table", fields: [{ name: "arbitrary_column", defaultAlignment: "left" }] }],
    data: { renamed_table: [
      { arbitrary_column: "<p>Compact text</p>" },
      { arbitrary_column: '<p style="text-align:center">Authored choice</p>' },
    ] },
  });
  assert.equal(argument.loops[0].rows[0].cells[0].paragraphs[0].jc, "left");
  assert.equal(argument.loops[0].rows[1].cells[0].paragraphs[0].jc, "center");
});

test("field defaults cover embedded tables while unspecified inline fields keep template alignment", () => {
  const argument = buildFillArgument("/tmp/template.docx", "/tmp/filled.docx", {
    slots: { scalars: [{ name: "cover_title" }, { name: "assessment", type: "blockText" }], loops: [] },
    structureVariables: [{ name: "assessment", defaultAlignment: "left" }],
    data: { cover_title: "Course title", assessment: '<p>Introduction</p><table><tr><td>Body</td><td style="text-align:center">Heading</td></tr></table>' },
  });
  assert.equal(argument.scalars[0].align, undefined);
  const blocks = argument.scalars[1].paragraphs;
  assert.equal(blocks[0].jc, "left");
  assert.equal(blocks[1].spans[0][0].paragraphs[0].jc, "left");
  assert.equal(blocks[1].spans[0][1].paragraphs[0].jc, "center");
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

test("buildFillArgument carries rich text features (tables, page breaks, align, super/sub, strikeout)", () => {
  const options = {
    slots: {
      scalars: [
        { name: "title", tag: "s__title", type: "inlineText", richText: true },
        { name: "rich_block", tag: "s__block_rich", type: "blockText", richText: true },
      ],
      loops: [
        {
          name: "matrix",
          tag: "s__loop_matrix",
          fields: [
            { name: "week", cellIndex: 0 },
            { name: "content", cellIndex: 1, richText: true },
          ],
        },
      ],
    },
    data: {
      title: "Course 101<sup>st</sup> edition",
      rich_block:
        "<p style='text-align: center'>Centered Title</p>" +
        "<table><tr><th>Col 1</th><th>Col 2</th></tr><tr><td>Val A</td><td>Val B</td></tr></table>" +
        "<div data-page-break='true'></div>" +
        "<p>H<sub>2</sub>O and <s>deprecated</s> formula</p>",
      matrix: [
        {
          week: "1",
          content: "<ul><li>Item 1</li><li>Item 2</li></ul>",
        },
      ],
    },
    defaultFontFamily: "Calibri",
  };

  const argument = buildFillArgument("/tmp/compiled.docx", "/tmp/filled.docx", options);
  const json = JSON.stringify(argument);

  // Plan side: the parsed data must describe every feature…
  assert.ok(json.includes('"jc":"center"'), "centered paragraph carries its justification");
  assert.ok(json.includes('"type":"table"') && json.includes("Col 1") && json.includes("Val A"), "table ships as row data");
  assert.ok(json.includes('"type":"pageBreak"'), "page break ships as a paragraph entry");
  assert.ok(json.includes('"superscript":true') && json.includes('"subscript":true'), "super/sub runs survive parsing");
  assert.ok(json.includes('"strikeout":true'), "strikeout run survives parsing");
  assert.ok(argument.loops[0].rows[0].cells[1].paragraphs.length >= 2, "bullet list becomes multiple paragraphs");

  // Script side: the static program must know how to apply each feature.
  const script = fs.readFileSync(
    path.join(__dirname, "..", "src", "modules", "templates", "builder", "scripts", "fill-document.script.js"),
    "utf8",
  );
  assert.ok(script.includes("function createRichTable"));
  assert.ok(script.includes("AddPageBreak()"));
  // Filled values default to justified alignment; explicit choices override it.
  assert.ok(script.includes('p.SetJc(explicitJc || "both")'));
  assert.ok(script.includes('SetVertAlign("superscript")'));
  assert.ok(script.includes('SetVertAlign("subscript")'));
  assert.ok(script.includes("SetStrikeout(true)"));
  assert.ok(script.includes("AddLineBreak()"));
});

test("end-to-end: declarative fill with rich text (table, pageBreak, align, sub/sup, strikeout) executes cleanly via ONLYOFFICE", async () => {
  const compiledPath = "/tmp/test-e2e-capstone-compiled.docx";
  if (!fs.existsSync(compiledPath)) return;

  const fillData = {
    course_title: "ADVANCED <sup>AI</sup> &amp; <s>LEGACY</s> SYSTEMS",
    course_code: "CS-500",
    suggested_additional_references:
      "<p style='text-align: right'>Right-aligned header</p>" +
      "<table><tr><th>Tool</th><th>Version</th></tr><tr><td>Node.js</td><td>22.x</td></tr></table>" +
      "<div data-page-break='true'></div>" +
      "<p>Water is H<sub>2</sub>O and energy is E = mc<sup>2</sup></p>",
    course_outline_and_timeframe: [
      { week: "Week 1", course_content: "<ul><li>Nested bullet 1</li><li>Nested bullet 2</li></ul>" },
      { week: "Week 2", course_content: "<p style='text-align: justify'>Justified long text in cell</p>" },
    ],
  };

  const zip = new AdmZip(compiledPath);
  const slotsJson = zip.readAsText("customXml/syllabus-slots.json");
  const manifest = JSON.parse(slotsJson);

  const { buffer } = await buildDocumentWithDocbuilder(compiledPath, fillData, {
    slots: manifest.slots,
  });

  assert.ok(buffer && buffer.length > 10000);
  const filledZip = new AdmZip(buffer);
  const xml = filledZip.readAsText("word/document.xml");

  assert.ok(xml.includes("ADVANCED"));
  assert.ok(xml.includes("CS-500"));
  assert.ok(xml.includes("Right-aligned header"));
  assert.ok(xml.includes("Tool"));
  assert.ok(xml.includes("Node.js"));
  assert.ok(xml.includes("Nested bullet 1"));
});


