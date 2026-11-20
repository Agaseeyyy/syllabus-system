"use strict";

// §67 — weekly reference spacing + export URL/list alignment.
// Storage is plain text with ONE blank line between books; the separator is
// centralized in joinReferenceLines() because citationCellHash() hashes the
// exact cell string. Alignment is read-time only, in the DOCX/PDF builder.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  joinReferenceLines,
  REFERENCE_CELL_SEPARATOR,
  citationLinesFromReferenceText,
} = require("../src/modules/ai/references/citation-matching");
const {
  citationCellHash,
  validateRowMapping,
  CITATION_MAPPING_VERSION,
  CITATION_POLICY_VERSION,
} = require("../src/modules/ai/references/topic-citation-bindings");
const { parseHtmlToParagraphs } = require("../src/modules/templates/builder/html-parse");
const { applyDefaultAlignment, buildFillArgument } = require("../src/modules/templates/builder/docbuilder");

const BOOK_A = "Author One. 2020. First Book on Networking. Campus Press. https://lib/?biblionumber=1.";
const BOOK_B = "Author Two. 2021. Second Book on Networking. Campus Press. https://lib/?biblionumber=2.";
const BOOK_C = "Author Three. 2022. Third Book on Networking. Campus Press. https://doi.org/10.1/example.";

// ---------------------------------------------------------------------------
// A) Blank line between weekly reference entries
// ---------------------------------------------------------------------------

test("§67 A1 joinReferenceLines trims, drops empty entries, and joins with a blank line", () => {
  assert.equal(REFERENCE_CELL_SEPARATOR, "\n\n");
  assert.equal(joinReferenceLines([" A ", "", "B", "   ", null, undefined]), "A\n\nB");
  assert.equal(joinReferenceLines([BOOK_A, BOOK_B]), `${BOOK_A}\n\n${BOOK_B}`);
  assert.equal(joinReferenceLines([BOOK_A]), BOOK_A);
  assert.equal(joinReferenceLines([]), "");
  assert.equal(joinReferenceLines(null), "");
});

test("§67 A2 citationLinesFromReferenceText parity: single vs double newline", () => {
  const single = [BOOK_A, BOOK_B, BOOK_C].join("\n");
  const double = [BOOK_A, BOOK_B, BOOK_C].join("\n\n");
  const expected = [BOOK_A, BOOK_B, BOOK_C];
  assert.deepEqual(citationLinesFromReferenceText(double), expected);
  assert.deepEqual(citationLinesFromReferenceText(double), citationLinesFromReferenceText(single));
  // Canonical HTML shape (one <p> per book, empty paragraph between) is parity too.
  const html = `<p>${BOOK_A}</p><p></p><p>${BOOK_B}</p>`;
  assert.deepEqual(citationLinesFromReferenceText(html), [BOOK_A, BOOK_B]);
});

test("§67 A3 same logical lines hash identically through the helper (writer/validator contract)", () => {
  const lines = [BOOK_A, BOOK_B];
  const cell = joinReferenceLines(lines);
  assert.equal(cell, lines.join("\n\n"));
  assert.equal(citationCellHash(cell), citationCellHash(lines.join("\n\n")));
  assert.notEqual(citationCellHash(cell), citationCellHash(lines.join("\n")),
    "the separator is part of the hashed identity — all writers must agree");
});

function validMapping(cell, renderedCitations) {
  const sources = renderedCitations.map((_citation, index) => ({
    kind: "catalog", sourceId: `b${index + 1}`, bookId: `b${index + 1}`, citationId: `b:${index + 1}`,
    title: `Book ${index + 1}`, identityFingerprint: `fp-${index + 1}`, role: "credited",
    campus: true, inBibliography: false,
  }));
  const evidence = renderedCitations.map((_citation, index) => ({
    evidenceId: `e${index + 1}`, sourceId: `b${index + 1}`, basis: "catalog_title",
    contentHash: "c".repeat(64), text: `Book ${index + 1}`, locator: null,
  }));
  const components = renderedCitations.map((_citation, index) => ({ id: `t1:c${index + 1}`, phrase: `Component ${index + 1}` }));
  const assignments = components.map((component, index) => ({
    componentId: component.id, sourceId: `b${index + 1}`, evidenceId: `e${index + 1}`,
    basis: "catalog_title", method: "direct_phrase", quote: `Book ${index + 1}`,
  }));
  return {
    contractVersion: CITATION_MAPPING_VERSION,
    sourceMembership: "weekly",
    rowId: "row_1", rowIndex: 0, topicField: "topic", topicHash: "a".repeat(24),
    topicText: "Networking fundamentals", classification: "instructional",
    topics: [{ id: "t1", text: "Networking fundamentals", hash: "b".repeat(24), components }],
    sources, evidence, assignments,
    gaps: [], status: "complete", citationCellHash: citationCellHash(cell),
    renderedCitations, renderedCell: cell, policyVersion: CITATION_POLICY_VERSION,
    courseContextHash: null,
    retrievalStatus: { pathsCompleted: 0, truncated: false, unavailable: false },
  };
}

test("§67 A4 validateRowMapping accepts a new \\n\\n cell both with renderedCell and via the fallback join", () => {
  const lines = [BOOK_A, BOOK_B, BOOK_C];
  const cell = joinReferenceLines(lines);
  const withCell = validateRowMapping(validMapping(cell, lines));
  assert.equal(withCell.ok, true, withCell.error);
  // Mappings created before renderedCell was attached rely on the shared join.
  const fallback = validMapping(cell, lines);
  delete fallback.renderedCell;
  assert.equal(validateRowMapping(fallback).ok, true, validateRowMapping(fallback).error);
  // A mismatch is still rejected (hash is separator-sensitive by design).
  const wrong = validMapping(lines.join("\n"), lines);
  wrong.citationCellHash = citationCellHash(cell);
  assert.equal(validateRowMapping(wrong).ok, false);
});

test("§67 A5 legacy single-newline cells still extract and validate (no migration)", () => {
  const legacy = [BOOK_A, BOOK_B].join("\n");
  assert.deepEqual(citationLinesFromReferenceText(legacy), [BOOK_A, BOOK_B]);
  const mapping = validMapping(legacy, [BOOK_A, BOOK_B]);
  assert.equal(validateRowMapping(mapping).ok, true, validateRowMapping(mapping).error);
  assert.equal(mapping.citationCellHash, citationCellHash(legacy), "existing stored hash is unchanged");
});

test("§67 A6 parseHtmlToParagraphs('A\\n\\nB') yields 3 paragraphs with an empty middle (visible blank line)", () => {
  const paragraphs = parseHtmlToParagraphs(`${BOOK_A}\n\n${BOOK_B}`);
  assert.equal(paragraphs.length, 3);
  assert.match(paragraphs[0].runs[0].text, /First Book/);
  assert.equal(paragraphs[1].runs[0].text, "");
  assert.match(paragraphs[2].runs[0].text, /Second Book/);
});

test("§67 A7 every weekly-cell writer joins through the shared helper", () => {
  const root = path.resolve(__dirname, "../src/modules/ai");
  const sites = [
    { file: "references/topic-citation-planner.js", min: 3, forbidden: [
      'const cell = renderedCitations.join("\\n");',
      'const cell = mapping.renderedCitations.join("\\n");',
      'planRows[mapping.rowIndex][referencesField] = mapping.renderedCitations.join("\\n");',
    ] },
    { file: "references/topic-citation-bindings.js", min: 1, forbidden: [
      'mapping.renderedCitations.join("\\n")',
    ] },
    { file: "generation/reference-postprocess.js", min: 4, forbidden: [
      'const cell = renderedCitations.join("\\n");',
      'plan.rows[rowIndex][columns.referencesField] = catalogCitations.join("\\n");',
      'cell = catalogCitations.join("\\n");',
    ] },
    { file: "generation/operation-run.js", min: 1, forbidden: [
      'const joined = finalLines.join("\\n");',
    ] },
  ];
  for (const site of sites) {
    const source = fs.readFileSync(path.join(root, site.file), "utf8");
    const uses = (source.match(/joinReferenceLines\(/g) || []).length;
    assert.ok(uses >= site.min, `${site.file}: expected >=${site.min} joinReferenceLines calls, got ${uses}`);
    for (const legacy of site.forbidden) {
      assert.ok(!source.includes(legacy), `${site.file}: legacy join still present: ${legacy}`);
    }
  }
});

// ---------------------------------------------------------------------------
// B) URL / list default-left at the read-time export boundary
// ---------------------------------------------------------------------------

const para = (text, extra = {}) => ({ runs: [{ text }], ...extra });

test("§67 B1 URL paragraph with no explicit/default alignment defaults to left", () => {
  const [out] = applyDefaultAlignment([para(BOOK_A)], undefined);
  assert.equal(out.jc, "left");
});

test("§67 B2 explicit justify on a URL paragraph is preserved (never demoted)", () => {
  const [out] = applyDefaultAlignment([para(BOOK_A, { jc: "both" })], undefined);
  assert.equal(out.jc, "both");
});

test("§67 B3 explicit left / center / right on a URL paragraph all win", () => {
  for (const jc of ["left", "center", "right"]) {
    const [out] = applyDefaultAlignment([para(BOOK_A, { jc })], undefined);
    assert.equal(out.jc, jc);
  }
});

test("§67 B4 configured template alignment still overrides the URL fallback", () => {
  const [out] = applyDefaultAlignment([para(BOOK_A)], "both");
  assert.equal(out.jc, "both", "an explicit defaultAlignment: justify is a user choice and wins");
  const [left] = applyDefaultAlignment([para(BOOK_A)], "left");
  assert.equal(left.jc, "left");
});

test("§67 B5 non-URL prose keeps the historical both (justify) fallback", () => {
  const [out] = applyDefaultAlignment([para("A plain prose sentence with no web address in it at all.")], undefined);
  assert.equal(out.jc, "both");
});

test("§67 B6 lists (and hanging indents) still default to left, including serialized justify", () => {
  assert.equal(applyDefaultAlignment([para("Item one", { list: true })], undefined)[0].jc, "left");
  assert.equal(applyDefaultAlignment([para("Item one", { hangIndent: 24 })], undefined)[0].jc, "left");
  assert.equal(applyDefaultAlignment([para("Item one", { list: true, jc: "both" })], undefined)[0].jc, "left",
    "an old serialized list justification is still replaced");
});

test("§67 B7 mixed document: URL/list left, prose both, explicit controls untouched", () => {
  const paragraphs = [
    para("Prose paragraph without any link here at all."),
    para(BOOK_A),
    para("Bullet text", { list: true }),
    para(BOOK_B, { jc: "both" }),
    para("Centered heading", { jc: "center" }),
  ];
  const out = applyDefaultAlignment(paragraphs, undefined);
  assert.deepEqual(out.map(p => p.jc), ["both", "left", "left", "both", "center"]);
});

test("§67 B8 table-cell recursion applies the same rule", () => {
  const table = { type: "table", spans: [[{ paragraphs: [para(BOOK_A), para("Plain prose cell with no URL content.")] }]] };
  const [out] = applyDefaultAlignment([table], undefined);
  assert.deepEqual(out.spans[0][0].paragraphs.map(p => p.jc), ["left", "both"]);
});

test("§67 B9 buildFillArgument fill plan: blank-line-separated URL cell emits jc=left for URL entries", () => {
  const plan = buildFillArgument("/tmp/template.docx", "/tmp/out.docx", {
    slots: { scalars: [], loops: [{ name: "learning_plan", tag: "lp", fields: [{ name: "refs", cellIndex: 0 }] }] },
    data: { learning_plan: [{ refs: `${BOOK_A}\n\n${BOOK_B}` }] },
  });
  const cell = plan.loops[0].rows[0].cells[0];
  assert.equal(cell.paragraphs.length, 3, "blank line becomes an empty middle paragraph");
  assert.deepEqual(cell.paragraphs.map(p => p.jc), ["left", "both", "left"],
    "the URL entries are un-stretched; the empty separator paragraph has no visible text");
});

test("§67 B10 buildFillArgument fill plan: explicit-alignment controls are preserved", () => {
  const slots = { scalars: [], loops: [{ name: "learning_plan", tag: "lp", fields: [{ name: "refs", cellIndex: 0 }] }] };
  const justifyPlan = buildFillArgument("/tmp/template.docx", "/tmp/out.docx", {
    slots, data: { learning_plan: [{ refs: `<p style="text-align: justify;">${BOOK_A}</p>` }] },
  });
  const leftPlan = buildFillArgument("/tmp/template.docx", "/tmp/out.docx", {
    slots, data: { learning_plan: [{ refs: `<p style="text-align: left;">${BOOK_A}</p>` }] },
  });
  assert.equal(justifyPlan.loops[0].rows[0].cells[0].paragraphs[0].jc, "both");
  assert.equal(leftPlan.loops[0].rows[0].cells[0].paragraphs[0].jc, "left");
});
