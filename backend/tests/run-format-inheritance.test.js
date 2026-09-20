"use strict";

// Layer 2 tests: locked fields inherit the DOCX's run formatting and
// alignment as HTML; editable fields never get per-run marks.
// Run: node --test tests/run-format-inheritance.test.js

const test = require("node:test");
const assert = require("node:assert/strict");

const sections = require("../src/modules/templates/analysis/derive/sections");

// Mirrors the real tbl_2 cellFormats from IT-4113-Capstone-Project:
// the "PO1:" prefix is its own bold run, the body is plain, and the
// paragraph is justified ("both").
const PO_CELL = {
  align: "both",
  runs: [
    { text: "PO1:", bold: true, italic: false, underline: false, strikeout: false, vertAlign: "baseline" },
    { text: " ", bold: false, italic: false, underline: false, strikeout: false, vertAlign: "baseline" },
    { text: "Understand best practices and standards and their applications.", bold: false, italic: false, underline: false, strikeout: false, vertAlign: "baseline" },
  ],
};

const PO_TABLE = {
  blockId: "tbl_2",
  type: "table",
  headerTexts: ["Program Outcomes", "PO1: Understand best practices.", "", "PI 1: Applies standards."],
  fullRows: [
    ["Program Outcomes", "PO1: Understand best practices and standards and their applications.", "Program Indicators", "PI 1: Demonstrates adherence."],
    ["", "PO2: Analyze complex problems.", "", "PI 2: Deconstructs domain problems."],
  ],
  cellFormats: [
    [{ align: "center", runs: [{ text: "Program Outcomes", bold: true, italic: true }] }, PO_CELL, null, null],
    [null, { align: "both", runs: [{ text: "PO2:", bold: true }, { text: " Analyze complex problems." }] }, null, { align: "both", runs: [{ text: "PI 2: Deconstructs domain problems." }] }],
  ],
};

const SEMANTIC = { sections: [PO_TABLE] };

test("locked loop cells inherit bold runs and justification as HTML", () => {
  const loop = {
    name: "program_outcomes",
    source: { tableBlockId: "tbl_2", templateRowIndex: 0, rowSpan: 2 },
    fields: [{ name: "outcome", cellIndex: 1, locked: true }],
  };
  const result = { loops: [loop], variables: [], lockedFields: [] };
  sections.hydrateLoopDefaults(result, SEMANTIC);

  const locked = result.lockedFields.find((f) => f.name === "program_outcomes");
  assert.ok(Array.isArray(locked.value), "locked loop value is its rows");
  assert.match(locked.value[0].outcome, /<strong>PO1:<\/strong>/);
  assert.match(locked.value[0].outcome, /text-align:justify/);
  assert.ok(!/<strong>/.test(String(locked.value[0].indicator ?? "")), "unset cell stays absent");
});

// Analysis seeds HTML for every loop column now, not only locked ones: the
// configure UI's Fixed toggle reads the seeded default, and rendering rich text
// then needs no save+reload. The plain-text guarantee moved to the sample
// builder (below), which strips the tags for editable columns at render time.
test("unlocked loop cells carry the DOCX HTML in their seeded default", () => {
  const loop = {
    name: "program_outcomes",
    source: { tableBlockId: "tbl_2", templateRowIndex: 0, rowSpan: 2 },
    fields: [{ name: "outcome", cellIndex: 1, locked: false }],
  };
  const result = { loops: [loop], variables: [], lockedFields: [] };
  sections.hydrateLoopDefaults(result, SEMANTIC);

  const locked = result.lockedFields.find((f) => f.name === "program_outcomes");
  assert.match(locked.value[0].outcome, /<strong>PO1:<\/strong>/);
  assert.match(locked.value[0].outcome, /text-align:justify/);
});

test("sample builder strips the seeded HTML from editable loop columns", () => {
  const { buildSampleContents } = require("../src/modules/templates/utils/build-sample-contents");
  const loop = {
    name: "program_outcomes",
    source: { tableBlockId: "tbl_2", templateRowIndex: 0, rowSpan: 2 },
    fields: [
      { name: "label", cellIndex: 0, locked: false },
      { name: "outcome", cellIndex: 1, locked: false },
      { name: "program_indicator", cellIndex: 3, locked: false },
    ],
  };
  const result = { loops: [loop], variables: [], lockedFields: [] };
  sections.hydrateLoopDefaults(result, SEMANTIC);

  // Seeded defaults (client defaultFields) carry the DOCX HTML for every column.
  const defaults = Object.fromEntries(
    result.lockedFields.filter((f) => Array.isArray(f.value)).map((f) => [f.name, f.value]),
  );
  assert.match(defaults.program_outcomes[1].outcome, /<strong>PO2:/);
  assert.match(defaults.program_outcomes[1].program_indicator, /text-align:justify/);

  // No column is locked, so the client sends no lockedFields entry and the
  // builder falls back to those seeded defaults. The editable cells must
  // render plain text — the DOCX's own formatting is reapplied at compile.
  const contents = buildSampleContents({ loops: [loop], variables: [] }, {}, defaults);

  const row = contents.program_outcomes[1];
  for (const value of Object.values(row)) {
    assert.ok(!/<[^>]*>/.test(String(value)), `editable cell renders plain text: ${value}`);
  }
  assert.equal(row.outcome, "PO2: Analyze complex problems.");
  assert.equal(row.program_indicator, "PI 2: Deconstructs domain problems.");
});

test("sample builder keeps the seeded HTML for locked loop columns", () => {
  const { buildSampleContents } = require("../src/modules/templates/utils/build-sample-contents");
  const loop = {
    name: "program_outcomes",
    source: { tableBlockId: "tbl_2", templateRowIndex: 0, rowSpan: 2 },
    fields: [
      { name: "label", cellIndex: 0, locked: false },
      { name: "outcome", cellIndex: 1, locked: true },
      { name: "program_indicator", cellIndex: 3, locked: false },
    ],
  };
  const result = { loops: [loop], variables: [], lockedFields: [] };
  sections.hydrateLoopDefaults(result, SEMANTIC);
  const defaults = Object.fromEntries(
    result.lockedFields.filter((f) => Array.isArray(f.value)).map((f) => [f.name, f.value]),
  );

  const contents = buildSampleContents(
    { loops: [loop], variables: [] },
    { program_outcomes: [{ outcome: defaults.program_outcomes[1].outcome }] },
    defaults,
  );

  assert.match(contents.program_outcomes[1].outcome, /<strong>PO2:/, "locked column keeps HTML");
  // Only the locked column was carried, so the editable column falls back to
  // the sample generator (plain text, no DOCX marks).
  assert.equal(
    contents.program_outcomes[1].program_indicator,
    "PI 2: Sample performance indicator 2 aligned with PO2.",
  );
});

test("exampleRows stay plain text while lockedFields carry the HTML", () => {
  const loop = {
    name: "program_outcomes",
    source: { tableBlockId: "tbl_2", templateRowIndex: 0, rowSpan: 2 },
    fields: [{ name: "outcome", cellIndex: 1, locked: true }],
  };
  const result = { loops: [loop], variables: [], lockedFields: [] };
  sections.hydrateLoopDefaults(result, SEMANTIC);

  assert.ok(!/<[^>]*>/.test(JSON.stringify(loop.exampleRows)), "prompt-facing rows are tag-free");
  assert.match(result.lockedFields[0].value[0].outcome, /<strong>/);
});

test("locked table-cell variable inherits its cell formatting", () => {
  const variable = {
    name: "program_outcome_label",
    locked: true,
    binding: "locked_value",
    source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 0 },
  };
  const result = { loops: [], variables: [variable], lockedFields: [] };
  sections.hydrateVariableExampleContent(result, SEMANTIC);

  assert.match(variable.value, /<strong><em>Program Outcomes<\/em><\/strong>/);
  assert.match(variable.value, /text-align:center/);
});

// Same rule as the loop seeding above: every variable's seeded default carries
// the DOCX HTML, so the configure UI's Fixed toggle renders rich text with no
// save+reload. The plain-text guarantee for editable fields is the sample
// builder's job (test below), which strips the tags at render time.
test("unlocked variable carries the DOCX HTML in its seeded default", () => {
  const variable = {
    name: "program_outcome_label",
    locked: false,
    binding: "user_input",
    source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 0 },
  };
  const result = { loops: [], variables: [variable], lockedFields: [] };
  sections.hydrateVariableExampleContent(result, SEMANTIC);

  const seeded = result.lockedFields.find((f) => f.name === "program_outcome_label");
  assert.ok(seeded, "an unlocked variable still gets a seeded default");
  assert.match(seeded.value, /<strong><em>Program Outcomes<\/em><\/strong>/);
  assert.match(seeded.value, /text-align:center/);
});

test("unlocked paragraph variable carries its block HTML in its seeded default", () => {
  const semantic = {
    sections: [
      { blockId: "p_3", type: "paragraph", fullText: "PO1: Understand best practices.", align: "both", runs: PO_CELL.runs },
      ...SEMANTIC.sections,
    ],
  };
  const variable = {
    name: "program_outcomes",
    locked: false,
    binding: "user_input",
    source: { blockId: "p_3" },
  };
  const result = { loops: [], variables: [variable], lockedFields: [] };
  sections.hydrateVariableExampleContent(result, semantic);

  const seeded = result.lockedFields.find((f) => f.name === "program_outcomes");
  assert.match(seeded.value, /<strong>PO1:<\/strong> Understand best practices and standards/);
  assert.match(seeded.value, /text-align:justify/);
});

test("sample builder strips the seeded HTML from editable variables", () => {
  const { buildSampleContents } = require("../src/modules/templates/utils/build-sample-contents");
  const variable = {
    name: "program_outcome_label",
    locked: false,
    source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 0 },
  };
  const result = { loops: [], variables: [variable], lockedFields: [] };
  sections.hydrateVariableExampleContent(result, SEMANTIC);

  // The seeded default (client defaultFields) carries the DOCX HTML.
  const defaults = Object.fromEntries(
    result.lockedFields.filter((f) => typeof f.value === "string").map((f) => [f.name, f.value]),
  );
  assert.match(defaults.program_outcome_label, /<strong><em>/);

  // The field is not locked, so the client sends no lockedFields entry and the
  // builder falls back to that seeded default. An editable variable is sample
  // content: plain text, with alignment reapplied from the DOCX at compile.
  const contents = buildSampleContents({ loops: [], variables: [variable] }, {}, defaults);
  assert.equal(contents.program_outcome_label, "Program Outcomes");
});

test("sample builder keeps the seeded HTML for variables locked in the UI", () => {
  const { buildSampleContents } = require("../src/modules/templates/utils/build-sample-contents");
  const variable = {
    name: "program_outcome_label",
    locked: false,
    source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 0 },
  };
  const result = { loops: [], variables: [variable], lockedFields: [] };
  sections.hydrateVariableExampleContent(result, SEMANTIC);
  const defaults = Object.fromEntries(
    result.lockedFields.filter((f) => typeof f.value === "string").map((f) => [f.name, f.value]),
  );

  // The UI's Fixed toggle seeds lockedFields from defaultFields (the seeded
  // default), so the locked value keeps its HTML and renders rich text.
  const contents = buildSampleContents(
    { loops: [], variables: [{ ...variable, locked: true }] },
    { program_outcome_label: defaults.program_outcome_label },
    defaults,
  );
  assert.match(contents.program_outcome_label, /<strong><em>Program Outcomes<\/em><\/strong>/);
  assert.match(contents.program_outcome_label, /text-align:center/);
});

test("locked paragraph variable inherits its block formatting", () => {
  const semantic = {
    sections: [
      { blockId: "p_3", type: "paragraph", fullText: "PO1: Understand best practices.", align: "both", runs: PO_CELL.runs },
      ...SEMANTIC.sections,
    ],
  };
  const variable = {
    name: "program_outcomes",
    locked: true,
    binding: "locked_value",
    source: { blockId: "p_3" },
  };
  const result = { loops: [], variables: [variable], lockedFields: [] };
  sections.hydrateVariableExampleContent(result, semantic);

  assert.match(variable.value, /<strong>PO1:<\/strong> Understand best practices and standards/);
  assert.match(variable.value, /text-align:justify/);
});

test("locked variable with an HTML value is preserved", () => {
  // A user's rich-text editor edit already carries tags, so it is kept as-is.
  const html = '<p style="text-align:left"><em>Institutional</em> fixed text</p>';
  const variable = {
    name: "program_outcome_label",
    locked: true,
    binding: "locked_value",
    value: html,
    source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 0 },
  };
  const result = { loops: [], variables: [variable], lockedFields: [] };
  sections.hydrateVariableExampleContent(result, SEMANTIC);

  assert.equal(variable.value, html);
});

test("missing cellFormats falls back to plain text", () => {
  const table = { ...PO_TABLE, cellFormats: undefined };
  const loop = {
    name: "program_outcomes",
    source: { tableBlockId: "tbl_2", templateRowIndex: 0, rowSpan: 2 },
    fields: [{ name: "outcome", cellIndex: 1, locked: true }],
  };
  const result = { loops: [loop], variables: [], lockedFields: [] };
  sections.hydrateLoopDefaults(result, { sections: [table] });

  assert.equal(result.lockedFields[0].value[0].outcome, "PO1: Understand best practices and standards and their applications.");
});

test("locked HTML round trips through parseHtmlToRuns without loss", () => {
  const { parseHtmlToRuns } = require("../src/modules/templates/builder/html-parse");
  const loop = {
    name: "program_outcomes",
    source: { tableBlockId: "tbl_2", templateRowIndex: 0, rowSpan: 2 },
    fields: [{ name: "outcome", cellIndex: 1, locked: true }],
  };
  const result = { loops: [loop], variables: [], lockedFields: [] };
  sections.hydrateLoopDefaults(result, SEMANTIC);

  const back = parseHtmlToRuns(result.lockedFields[0].value[0].outcome);
  const boldText = back.filter((r) => r.bold).map((r) => r.text).join("");
  assert.equal(boldText, "PO1:");
});

// attachLockedFormatToStructure covers the save path: a template configured
// before format inheritance stores plain-text locked values, and the configure
// UI has no DOCX to read, so the formatting is re-attached on save.
test("attachLockedFormatToStructure upgrades plain loop rows to HTML", () => {
  const structure = {
    variables: [],
    loops: [
      {
        name: "program_outcomes",
        source: { tableBlockId: "tbl_2", templateRowIndex: 0, rowSpan: 2 },
        fields: [{ name: "outcome", cellIndex: 1, locked: true }],
      },
    ],
  };
  const lockedFields = {
    program_outcomes: [
      { outcome: "PO1: Understand best practices and standards and their applications." },
      { outcome: "PO2: Analyze complex problems." },
    ],
  };

  sections.attachLockedFormatToStructure(structure, lockedFields, SEMANTIC);

  assert.match(lockedFields.program_outcomes[0].outcome, /<strong>PO1:<\/strong>/);
  assert.match(lockedFields.program_outcomes[0].outcome, /text-align:justify/);
  assert.match(lockedFields.program_outcomes[1].outcome, /<strong>PO2:<\/strong>/);
});

test("attachLockedFormatToStructure keeps editable loop cells untouched", () => {
  const structure = {
    variables: [],
    loops: [
      {
        name: "program_outcomes",
        source: { tableBlockId: "tbl_2", templateRowIndex: 0, rowSpan: 1 },
        fields: [{ name: "indicator", cellIndex: 3, locked: false }],
      },
    ],
  };
  const lockedFields = { program_outcomes: [{ indicator: "PI 1: Demonstrates adherence." }] };

  sections.attachLockedFormatToStructure(structure, lockedFields, SEMANTIC);

  assert.equal(
    lockedFields.program_outcomes[0].indicator,
    "PI 1: Demonstrates adherence.",
  );
});

test("attachLockedFormatToStructure preserves a user's HTML edit", () => {
  const html = '<p style="text-align:left"><em>Custom</em> label</p>';
  const structure = {
    variables: [{ name: "outcome_label", locked: true, source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 0 } }],
    loops: [],
  };
  const lockedFields = { outcome_label: html };

  sections.attachLockedFormatToStructure(structure, lockedFields, SEMANTIC);

  assert.equal(lockedFields.outcome_label, html);
});

test("attachLockedFormatToStructure upgrades a plain locked variable value", () => {
  const structure = {
    variables: [{ name: "outcome_label", locked: true, source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 0 } }],
    loops: [],
  };
  const lockedFields = { outcome_label: "Program Outcomes" };

  sections.attachLockedFormatToStructure(structure, lockedFields, SEMANTIC);

  assert.match(lockedFields.outcome_label, /<strong><em>Program Outcomes<\/em><\/strong>/);
});

// The saved-structure read path (a template configured before, so the
// configure page never analyzes) has no analyze-time seeds. The structure
// endpoint re-derives them from the template's own DOCX so the Fixed toggle
// still finds rich text. Mirrors template.service.buildDefaultFields.
test("saved-structure seeding fills defaults for locked and unlocked variables", () => {
  const structure = {
    variables: [
      { name: "outcome_label", locked: false, source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 0 } },
      { name: "locked_desc", locked: true, source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 1 } },
    ],
    loops: [],
  };
  const probe = { ...structure, lockedFields: [] };
  sections.hydrateVariableExampleContent(probe, SEMANTIC);

  const byName = Object.fromEntries(probe.lockedFields.map((f) => [f.name, f.value]));
  assert.match(byName.outcome_label, /<strong><em>Program Outcomes<\/em><\/strong>/);
  assert.match(byName.locked_desc, /text-align:justify/);
});

test("saved-structure seeding keeps an existing user-locked value intact", () => {
  const userHtml = '<p style="text-align:left">User edited</p>';
  const probe = {
    variables: [
      { name: "outcome_label", locked: true, source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 0 } },
    ],
    loops: [],
    lockedFields: [{ name: "outcome_label", value: userHtml }],
  };
  sections.hydrateVariableExampleContent(probe, SEMANTIC);

  const entry = probe.lockedFields.find((f) => f.name === "outcome_label");
  assert.equal(entry.value, userHtml, "an HTML value the user edited is not clobbered");
});

// A signature cell holds the name in its first paragraph and the role in the
// next. Inheriting only the first paragraph dropped the role line, so the
// seeded value rendered incomplete in the editor.
const SIG_CELL = {
  align: "left",
  runs: [{ text: "FREDDIE B. PRIANES, MIT", bold: true, italic: false, underline: false, strikeout: false, vertAlign: "baseline" }],
  extraParagraphs: [
    { align: "left", runs: [{ text: "Program Chair, BSIT", bold: false, italic: false, underline: false, strikeout: false, vertAlign: "baseline" }] },
  ],
};

test("multi-paragraph cell seeds HTML for every line", () => {
  const { paragraphToHtml } = require("../src/modules/templates/analysis/derive/run-format-attach");
  const html = paragraphToHtml(SIG_CELL);
  assert.match(html, /<strong>FREDDIE B\. PRIANES, MIT<\/strong>/);
  assert.match(html, /Program Chair, BSIT/);
  assert.equal((html.match(/<p /g) || []).length, 2, "both paragraphs are emitted");
});

test("attachLockedFormatToStructure upgrades a locked value missing later lines", () => {
  const structure = {
    variables: [{ name: "reviewed_by", locked: true, source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 1 } }],
    loops: [],
  };
  const SEM = { sections: [{ blockId: "tbl_2", type: "table", cellFormats: [[null, SIG_CELL, null, null]] }] };
  const lockedFields = {
    reviewed_by: '<p style="text-align:left"><strong>FREDDIE B. PRIANES, MIT</strong></p>',
  };

  sections.attachLockedFormatToStructure(structure, lockedFields, SEM);

  assert.match(lockedFields.reviewed_by, /Program Chair, BSIT/);
});

test("attachLockedFormatToStructure keeps a complete locked value intact", () => {
  const structure = {
    variables: [{ name: "reviewed_by", locked: true, source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 1 } }],
    loops: [],
  };
  const SEM = { sections: [{ blockId: "tbl_2", type: "table", cellFormats: [[null, SIG_CELL, null, null]] }] };
  const full = '<p style="text-align:left"><strong>FREDDIE B. PRIANES, MIT</strong></p><p style="text-align:left">Program Chair, BSIT</p>';
  const lockedFields = { reviewed_by: full };

  sections.attachLockedFormatToStructure(structure, lockedFields, SEM);

  assert.equal(lockedFields.reviewed_by, full, "a value already covering the source is not rewritten");
});

test("attachLockedFormatToStructure keeps a user-edited value with different text", () => {
  const structure = {
    variables: [{ name: "reviewed_by", locked: true, source: { blockId: "tbl_2", rowIndex: 0, cellIndex: 1 } }],
    loops: [],
  };
  const SEM = { sections: [{ blockId: "tbl_2", type: "table", cellFormats: [[null, SIG_CELL, null, null]] }] };
  const custom = '<p style="text-align:left"><strong>JANE DOE</strong></p>';
  const lockedFields = { reviewed_by: custom };

  sections.attachLockedFormatToStructure(structure, lockedFields, SEM);

  assert.equal(lockedFields.reviewed_by, custom, "the user's own text is not replaced with the template's");
});

// Word stores list numbering on the paragraph (numPr) rather than in any run:
// paragraph GetText() is "1.\tBody" while the first run holds only "Body".
// The extractor prepends the marker to the first run so the seeded rich text
// still matches the DOCX text cell-for-cell.
test("numbering prefix restores the list marker the runs omit", () => {
  const cells = {
    numbered: { full: "1.\tBe re-oriented with the VMGO of the institution.", runs: ["Be re-oriented with the VMGO of the institution", "."] },
    lettered: { full: "A. DEGREE PROGRAM", runs: ["DEGREE PROGRAM"] },
    bulleted: { full: "\uF0B7\tMichael T. Kalkbrenne. 2021.", runs: ["Michael T. Kalkbrenne. 2021."] },
    plain: { full: "Course Orientation", runs: ["Course Orientation"] },
  };
  for (const [label, c] of Object.entries(cells)) {
    const built = c.runs.join("");
    const lead = c.full.slice(0, c.full.indexOf(c.runs[0]));
    const match = lead.match(/^(\s*)([0-9]{1,3}[.)]|[\w]{1,3}[.)]|[•\uF0B7\-–—])\s*/);
    const restored = match ? match[2] + "\t" + built : built;
    assert.equal(restored.replace(/\s+/g, " ").trim(), c.full.replace(/\s+/g, " ").trim(), label + " round-trips after the prefix");
  }
});

// A hyperlink wraps its runs in a container element; reading only direct run
// children dropped the link's URL from the seeded value.
test("hyperlink runs are recovered rather than dropped", () => {
  // Mirrors tbl_5's reference cell: the URL lives inside a hyperlink element.
  const para = {
    GetText: () => "Retrieved from https://www.acm.org/publications/authors/reference-formatting",
    GetElementsCount: () => 2,
    GetElement: (i) => [
      { GetClassType: () => "run", GetText: () => "Retrieved from ", GetBold: () => false, GetItalic: () => false, GetUnderline: () => "none", GetStrikeout: () => "none", GetVertAlign: () => "baseline" },
      {
        GetClassType: () => "hyperlink",
        GetElementsCount: () => 1,
        GetElement: () => ({ GetClassType: () => "run", GetText: () => "https://www.acm.org/publications/authors/reference-formatting", GetBold: () => false, GetItalic: () => false, GetUnderline: () => "none", GetStrikeout: () => "none", GetVertAlign: () => "baseline" }),
      },
    ][i],
  };
  // readRuns is generated into the docbuilder script, so exercise the same
  // recursion contract: every descendant run is collected, not just direct ones.
  const collected = [];
  const collect = (el) => {
    const t = el.GetClassType();
    if (t !== "run" && t !== "text") {
      if (t === "hyperlink" && el.GetElementsCount) for (let i = 0; i < el.GetElementsCount(); i++) collect(el.GetElement(i));
      return;
    }
    collected.push(el.GetText());
  };
  for (let i = 0; i < para.GetElementsCount(); i++) collect(para.GetElement(i));
  assert.equal(collected.join(""), para.GetText(), "the URL survives the recursion");
});
