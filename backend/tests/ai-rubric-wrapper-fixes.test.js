"use strict";

// §54 — rubric table wrapper + dead-end message + pending filter fixes.
// All fixtures are self-contained; no DB, no model, no server.

const test = require("node:test");
const assert = require("node:assert/strict");

const { ensureTableWrappers } = require("../src/modules/ai/references/reference-html");
const { normalizeRubricTableAlignment } = require("../src/modules/ai/references/reference-html");
const { normalizeDeterministicOutputFormatting } = require("../src/modules/ai/generation/reference-postprocess");
const { parseHtmlToParagraphs } = require("../src/modules/templates/builder/html-parse");
const { withGroundingReasons, GENERIC_NOOP } = require("../src/modules/ai/generation/failure-reasons");
const { unexpiredProposals } = require("../src/modules/ai/generation/proposal-service");

const orphanBlock = (title, extra = "") =>
  `<p><strong>${title}</strong></p>` +
  `<thead><tr><th rowspan="2" style="text-align:center"${extra}>Criteria</th><th style="text-align:center">20</th></tr></thead>` +
  `<tbody><tr><td>Topic Selection</td><td style="text-align:center">Describes the topic.</td></tr></tbody>`;

// --- FIX #3: wrapper normalization -----------------------------------------

test("#3 a single orphan thead+tbody block is wrapped into one real <table>", () => {
  const input = orphanBlock("MIDTERM PROJECT RUBRIC");
  const out = ensureTableWrappers(input);
  assert.equal((out.match(/<table>/g) ?? []).length, 1);
  assert.equal((out.match(/<thead>/g) ?? []).length, 1);
  assert.match(out, /<p><strong>MIDTERM PROJECT RUBRIC<\/strong><\/p><table><thead>/);
  assert.match(out, /<\/tbody><\/table>$/);
  // Preceding heading and all cell content stay byte-identical.
  assert.equal(out.replace("<table>", "").replace("</table>", ""), input);
});

test("#3 multiple orphan blocks in one cell (IT 101 has 4 rubrics) each get a table", () => {
  const input = [
    orphanBlock("RUBRIC ONE"),
    orphanBlock("RUBRIC TWO"),
    orphanBlock("RUBRIC THREE"),
    orphanBlock("RUBRIC FOUR"),
  ].join("");
  const out = ensureTableWrappers(input);
  assert.equal((out.match(/<table>/g) ?? []).length, 4);
  assert.equal((out.match(/<\/table>/g) ?? []).length, 4);
  for (const title of ["RUBRIC ONE", "RUBRIC TWO", "RUBRIC THREE", "RUBRIC FOUR"]) {
    assert.match(out, new RegExp(`<strong>${title}</strong></p><table><thead>`));
  }
});

test("#3 idempotency: a second pass is a byte-for-byte no-op", () => {
  const input = [orphanBlock("A"), orphanBlock("B")].join("");
  const once = ensureTableWrappers(input);
  assert.equal(ensureTableWrappers(once), once);
  assert.equal(ensureTableWrappers(ensureTableWrappers(once)), once);
});

test("#3 already-wrapped content is untouched, including nested attributes", () => {
  const wrapped = `<table><thead><tr><th colspan="2" rowspan="1" style="text-align:center">Criteria</th></tr></thead><tbody><tr><td>Prose</td><td>20</td></tr></tbody></table>`;
  assert.equal(ensureTableWrappers(wrapped), wrapped);
  assert.equal(normalizeRubricTableAlignment(wrapped).includes('colspan="2"'), true);
  assert.equal(normalizeRubricTableAlignment(wrapped).includes('rowspan="1"'), true);
});

test("#3 attributes on orphan cells survive the wrap verbatim", () => {
  const input = orphanBlock("RULES", ' data-list-indent="36"');
  const out = ensureTableWrappers(input);
  for (const attr of ['rowspan="2"', 'style="text-align:center"', 'data-list-indent="36"']) {
    assert.equal(out.includes(attr), true, attr);
  }
});

test("#3 a bare orphan <tr> run (no thead/tbody) is also wrapped", () => {
  const input = "<p>Rubric</p><tr><td>A</td></tr><tr><td>B</td></tr>";
  const out = ensureTableWrappers(input);
  assert.equal((out.match(/<table>/g) ?? []).length, 1);
  assert.match(out, /<table><tr><td>A<\/td><\/tr><tr><td>B<\/td><\/tr><\/table>/);
});

test("#3 non-table rich text is returned unchanged", () => {
  for (const value of ["", null, undefined, 42, "<p>Hello</p>", "<ul><li>x</li></ul>"]) {
    assert.equal(ensureTableWrappers(value), value);
  }
});

// --- FIX #3: export parser sees real tables --------------------------------

test("#3 export parser: read-time wrap turns the 0-table stored cell into >= 4 table blocks", () => {
  const stored = [orphanBlock("R1"), orphanBlock("R2"), orphanBlock("R3"), orphanBlock("R4")].join("");
  // The stored cell itself carries 0 real <table> pairs (the §53 J4 defect);
  // the export builder's table pre-extraction regex would therefore find none.
  assert.equal((stored.match(/<table\b/gi) ?? []).length, 0);
  assert.equal((stored.match(/<table[\s\S]*?<\/table>/gi) ?? []).length, 0);
  // The normalized read/export path yields one table block per rubric.
  const after = parseHtmlToParagraphs(stored).filter((block) => block.type === "table").length;
  assert.ok(after >= 4, `expected >= 4 table blocks, got ${after}`);
  const wrapped = ensureTableWrappers(stored);
  // Criteria + rows survive as text inside the table blocks.
  const text = JSON.stringify(parseHtmlToParagraphs(wrapped));
  for (const label of ["R1", "R2", "R3", "R4", "Criteria", "Topic Selection"]) {
    assert.equal(text.includes(label), true, label);
  }
});

// --- FIX #3: write-side choke point + §51 invariants ------------------------

test("#3 the §51 post-generation choke point wraps then centers orphan rubrics", () => {
  const result = { course_assessment_measures: orphanBlock("CHOKED RUBRIC") };
  normalizeDeterministicOutputFormatting(
    [{ name: "course_assessment_measures", exampleContent: "Criteria | Rating" }],
    result,
  );
  assert.equal((result.course_assessment_measures.match(/<table>/g) ?? []).length, 1);
  assert.match(result.course_assessment_measures, /text-align:\s*center/);
  // Re-running the whole normalization is still idempotent.
  const once = result.course_assessment_measures;
  normalizeDeterministicOutputFormatting(
    [{ name: "course_assessment_measures", exampleContent: "Criteria | Rating" }],
    result,
  );
  assert.equal(result.course_assessment_measures, once);
});

test("#3 the choke point still leaves non-rubric fields byte-identical (§51 invariant)", () => {
  const html = orphanBlock("NOT A RUBRIC");
  const result = { grading_system: html, other_section: html };
  normalizeDeterministicOutputFormatting(
    [{ name: "grading_system", exampleContent: null }, { name: "other_section", exampleContent: null }],
    result,
  );
  assert.equal(result.grading_system, html);
  assert.equal(result.other_section, html);
});

// --- FIX #5: grounding reasons on the terminal dead-end --------------------

const recordedEvents = [
  { type: "model", message: "Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1" },
  { type: "grounding_gap", message: "Row 5: review scope is unknown. Specify earlier weeks before inheriting readings." },
  { type: "grounding_gap", message: "Bibliography constraints need review: campus_minimum_unmet_or_unresolved, recent_minimum_unmet_or_unresolved. No unrelated sources were added to fill a quota." },
  { type: "citation_reuse", message: "Tried 2 retained and 2 post-block shared candidate/component pair(s); 0 and 0 component(s) supported respectively." },
  { type: "failed", message: GENERIC_NOOP },
];

test("#5 the recorded dead-end shape carries the verbatim grounding reasons", () => {
  const message = withGroundingReasons(GENERIC_NOOP, recordedEvents);
  assert.equal(message.startsWith(GENERIC_NOOP + " "), true);
  for (const reason of [
    "Row 5: review scope is unknown. Specify earlier weeks before inheriting readings.",
    "campus_minimum_unmet_or_unresolved",
    "0 and 0 component(s) supported respectively.",
  ]) {
    assert.equal(message.includes(reason), true, reason);
  }
  // The generic line is not duplicated, and timing/model events stay out.
  assert.equal(message.split(GENERIC_NOOP).length - 1, 1);
  assert.equal(message.includes("Model:"), false);
});

test("#5 unchanged when no events exist, and unchanged for a non-generic error", () => {
  assert.equal(withGroundingReasons(GENERIC_NOOP, []), GENERIC_NOOP);
  assert.equal(withGroundingReasons(GENERIC_NOOP, null), GENERIC_NOOP);
  assert.equal(withGroundingReasons(GENERIC_NOOP, [{ type: "model", message: "noise" }]), GENERIC_NOOP);
  const specific = "The request targets course_outline, but the current selection is learning_plan.";
  assert.equal(withGroundingReasons(specific, recordedEvents), specific);
});

// --- FIX #4: pending list excludes expired proposals -----------------------

const record = (id, { expiresAt, appliedGroupIds = [], status = "PROPOSED" }) => ({
  id,
  syllabusId: "cmweqphg30001u9seyysrzc3i",
  status,
  groups: [{ id: "group_1", targetSection: "learning_plan", changes: {} }],
  appliedGroupIds,
  expiresAt,
  createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
});

test("#4 pending list excludes expired rows and includes valid ones", () => {
  const past = new Date(Date.now() - 60 * 1000).toISOString();
  const future = new Date(Date.now() + 60 * 1000).toISOString();
  const proposals = unexpiredProposals([
    record("expired", { expiresAt: past }),
    record("valid", { expiresAt: future }),
    record("partial", { expiresAt: past, appliedGroupIds: ["group_1"] }),
    record("applied", { expiresAt: past, status: "APPLIED" }),
  ]);
  assert.deepEqual(proposals.map((proposal) => proposal.proposalId), ["valid", "partial", "applied"]);
});

test("#4 pending list keeps the fromRecord shape and an empty input stays empty", () => {
  const future = new Date(Date.now() + 60 * 1000).toISOString();
  const [proposal] = unexpiredProposals([record("fresh", { expiresAt: future })]);
  assert.equal(proposal.status, "PROPOSED");
  assert.equal(typeof proposal.expiresAt, "string");
  assert.equal(proposal.groups.length, 1);
  assert.deepEqual(unexpiredProposals([]), []);
  assert.deepEqual(unexpiredProposals(null), []);
});

// --- §57: rubric TITLE centering above generated rubric tables --------------

const rubricBlock = (title, { styled = "" } = {}) =>
  `<p${styled ? ` ${styled}` : ""}><strong>${title}</strong></p>` +
  `<table><thead><tr><th>Criteria</th><th>20</th></tr></thead>` +
  `<tbody><tr><td>Prose descriptor</td><td>Needs improvement.</td></tr></tbody></table>`;

const TITLE = "COMPUTING WORKSTATION AND REQUIREMENTS PORTFOLIO RUBRIC";

test("§57 the bold title paragraph immediately above a rubric table is centered", () => {
  const out = normalizeRubricTableAlignment(rubricBlock(TITLE));
  assert.match(out, new RegExp(`^<p style="text-align:center"><strong>${TITLE}</strong></p><table>`));
  // Cell centering (§51/§54) is untouched; only the title paragraph gained alignment.
  assert.match(out, /<th style="text-align:center">Criteria<\/th>/);
  assert.match(out, /<td>Prose descriptor<\/td>/);
});

test("§57 all four rubric titles in one field are centered, tables unchanged", () => {
  const input = [1, 2, 3, 4].map((n) => rubricBlock(`RUBRIC ${n}`)).join("");
  const out = normalizeRubricTableAlignment(input);
  assert.equal((out.match(/<p style="text-align:center"><strong>RUBRIC \d<\/strong><\/p>/g) ?? []).length, 4);
  assert.equal((out.match(/<table>/g) ?? []).length, 4);
  assert.equal((out.match(/<thead>/g) ?? []).length, 4);
  assert.equal((out.match(/<th style="text-align:center">/g) ?? []).length, 8);
  // Descriptor cells (prose) are untouched by both passes, all four times.
  assert.equal((out.match(/<td>Prose descriptor<\/td>/g) ?? []).length, 4);
  assert.equal((out.match(/<td>Needs improvement\.<\/td>/g) ?? []).length, 4);
});

test("§57 a second pass is a byte-for-byte no-op (idempotent)", () => {
  const once = normalizeRubricTableAlignment([1, 2, 3, 4].map((n) => rubricBlock(`RUBRIC ${n}`)).join(""));
  assert.equal(normalizeRubricTableAlignment(once), once);
  assert.equal(normalizeRubricTableAlignment(normalizeRubricTableAlignment(once)), once);
});

test("§57 non-bold prose (and heading-caps prose) before a table is NOT centered", () => {
  const prose = `<p>This paragraph merely describes the rubric criteria in prose.</p><table><tr><th>Criteria</th></tr></table>`;
  const caps = `<p>COMPUTING WORKSTATION AND REQUIREMENTS PORTFOLIO RUBRIC</p><table><tr><th>Criteria</th></tr></table>`;
  const proseOut = normalizeRubricTableAlignment(prose);
  const capsOut = normalizeRubricTableAlignment(caps);
  assert.match(proseOut, /^<p>This paragraph merely/);
  assert.match(capsOut, /^<p>COMPUTING WORKSTATION/);
  assert.equal((proseOut.match(/<p style=/g) ?? []).length, 0);
  assert.equal((capsOut.match(/<p style=/g) ?? []).length, 0);
});

test("§57 an intervening prose paragraph stops title detection (conservative)", () => {
  const html = `<p><strong>RUBRIC TITLE</strong></p><p>Some prose between.</p><table><tr><th>Criteria</th></tr></table>`;
  const out = normalizeRubricTableAlignment(html);
  assert.match(out, /^<p><strong>RUBRIC TITLE<\/strong><\/p>/);
  assert.match(out, /<p>Some prose between\.<\/p>/);
});

test("§57 whitespace and comments between title and table are allowed", () => {
  const html = `<p><strong>RUBRIC TITLE</strong></p>\n<!-- keep -->\n<table><tr><th>Criteria</th></tr></table>`;
  const out = normalizeRubricTableAlignment(html);
  assert.match(out, /^<p style="text-align:center"><strong>RUBRIC TITLE<\/strong><\/p>\n<!-- keep -->\n<table>/);
});

test("§57 an already-centered title is preserved byte-identically", () => {
  // Header cells are pre-centered too, so the entire field must be a zero-byte no-op.
  const html = `<p style="text-align:center"><strong>${TITLE}</strong></p>` +
    `<table><thead><tr><th style="text-align:center">Criteria</th><th style="text-align:center">20</th></tr></thead>` +
    `<tbody><tr><td>Prose descriptor</td><td>Needs improvement.</td></tr></tbody></table>`;
  assert.equal(normalizeRubricTableAlignment(html), html);
});

test("§57 style is merged: other declarations survive, an existing alignment is replaced", () => {
  const merged = rubricBlock("RUBRIC", { styled: 'class="rt" style="margin:0pt;line-height:1.15"' });
  const out = normalizeRubricTableAlignment(merged);
  assert.match(out, /^<p class="rt" style="text-align:center;margin:0pt;line-height:1.15"><strong>RUBRIC<\/strong><\/p>/);
  const replaced = rubricBlock("RUBRIC", { styled: 'style="margin:0pt;text-align:justify;color:#000"' });
  const out2 = normalizeRubricTableAlignment(replaced);
  assert.match(out2, /^<p style="margin:0pt;text-align:center;color:#000"><strong>RUBRIC<\/strong><\/p>/);
});

test("§57 choke point centers titles in rubric fields only; non-rubric fields stay byte-zero", () => {
  const rubricHtml = [1, 2, 3, 4].map((n) => rubricBlock(`RUBRIC ${n}`)).join("");
  const result = { course_assessment_measures: rubricHtml, grading_system: rubricHtml, other_section: rubricHtml };
  normalizeDeterministicOutputFormatting([
    { name: "course_assessment_measures", exampleContent: "Criteria | Rating" },
    { name: "grading_system", exampleContent: null },
    { name: "other_section", exampleContent: null },
  ], result);
  assert.equal((result.course_assessment_measures.match(/<p style="text-align:center"><strong>/g) ?? []).length, 4);
  assert.equal(result.grading_system, rubricHtml);
  assert.equal(result.other_section, rubricHtml);
});

