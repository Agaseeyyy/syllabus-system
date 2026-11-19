"use strict";

// §54 — rubric table wrapper + dead-end message + pending filter fixes.
// All fixtures are self-contained; no DB, no model, no server.

const test = require("node:test");
const assert = require("node:assert/strict");

const { ensureTableWrappers } = require("../src/modules/ai/references/reference-html");
const { normalizeRubricTableAlignment } = require("../src/modules/ai/references/reference-html");
const { normalizeDeterministicOutputFormatting, normalizeOperationGroupsFormatting } = require("../src/modules/ai/generation/reference-postprocess");
const { canonicalizeWholeReferenceCell } = require("../src/modules/ai/references/reference-html");
const { citationLinesFromReferenceText } = require("../src/modules/ai/references/citation-matching");
const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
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


// --- §60: consolidated canonical storage — bounded path + dual-format consumers ---

// "Books\n…" template example (≥200 chars) — the §58 detector for canonical
// reference fields. Kept identical across all three paths by design.
const BOOKS_EXAMPLE = "Books\n" +
  "Michael T. Kalkbrenne. 2021. A Practical Guide to Instrument Development and Validation. CSPC Press. https://doi.org/10.7275/svg4-e671\n".repeat(3);

// 13 legacy pre-§58 citation lines (the shape stored on the bounded path),
// each >25 chars with author / year / title / publisher / URL.
const LEGACY_13 = Array.from({ length: 13 }, (_, index) =>
  `Legacy, Author ${index + 1}. ${2000 + index}. A legacy networking citation number ${index + 1}. Example Publisher. https://example.org/legacy/${index + 1}.`);

// The exact three additions persisted by R6b / V1 (biblionumbers verbatim).
const NEW_3 = [
  "Sharma, Sanjay. 2020. A text book of computer networks. S.K. Kataria & Sons. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11275.",
  "Rangisetti, Anil Kumar. 2023. Advanced network simulations simplified. Packt Publishing. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=30246.",
  "Shin, Bongsik. 2022. A practical introduction to enterprise network and security management. CRC Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=28535.",
];

const refEntry = (name) => ({ name, exampleContent: BOOKS_EXAMPLE, resourceContent: "references" });
const refStructure = (name = "suggested_additional_references") => ({ variables: [refEntry(name)], loops: [] });
const count = (text, re) => (String(text ?? "").match(re) ?? []).length;

test("§60 ops-path whole-cell: 13 legacy lines + 3 additions -> one canonical Books/ul/16 li", () => {
  const existingCell = LEGACY_13.join("\n");
  const group = {
    targetSection: "suggested_additional_references",
    changes: { values: [{ operationId: "op-1", value: { text: NEW_3.join("\n"), marks: [] } }] },
  };
  normalizeOperationGroupsFormatting([group], { suggested_additional_references: existingCell }, refStructure());
  const text = group.changes.values[0].value.text;
  assert.equal(count(text, /<ul\b/g), 1);
  assert.equal(count(text, /<li>/g), 16);
  assert.equal(count(text, /<strong>Books<\/strong>/g), 1);
  assert.equal(count(text, /data-list-style="disc"/g), 1);
  // Every legacy line keeps its exact identity inside its own <li>.
  for (const line of LEGACY_13) assert.equal(citationLinesFromReferenceText(text).includes(line), true, line);
  for (const n of ["11275", "30246", "28535"]) assert.equal(text.includes(`biblionumber=${n}`), true);
});

test("§60 dual-format extraction: canonical / plain / mixed cells all yield per-citation lines", () => {
  const canonical = canonicalizeWholeReferenceCell(NEW_3.join("\n"));
  const canonLines = citationLinesFromReferenceText(canonical);
  assert.deepEqual(canonLines, NEW_3); // author, title, year, URL all preserved, one per <li>
  // Plain legacy cell — byte-identical to the pre-§60 split.
  assert.deepEqual(citationLinesFromReferenceText(NEW_3.join("\n")), NEW_3);
  // Mixed cell: a legacy plain line beside a canonical list.
  const mixed = `${LEGACY_13[0]}\n\n${canonical}`;
  assert.deepEqual(citationLinesFromReferenceText(mixed), [LEGACY_13[0], ...NEW_3]);
  // Escaped canonical HTML (the old V1 mixed-cell defect shape) is decoded.
  const escaped = `${NEW_3[0]}\n\n${canonical.replace(/</g, "&lt;").replace(/>/g, "&gt;")}`;
  assert.equal(citationLinesFromReferenceText(escaped).length, 4);
});

test("§60 the exact V1 409 scenario: canonical whole cell resolves 3 lines; R1 control 11 lines", () => {
  // V1 root cause: the mixed cell collapsed the whole <ul> into ONE line.
  // The canonical whole cell must instead yield one resolvable line per <li>.
  const group = { targetSection: "suggested_additional_references", changes: { values: [{ operationId: "op-1", value: { text: NEW_3.join("\n") } }] } };
  normalizeOperationGroupsFormatting([group], { suggested_additional_references: LEGACY_13.join("\n") }, refStructure());
  const canonicalCell = group.changes.values[0].value.text;
  const lines = citationLinesFromReferenceText(canonicalCell);
  assert.equal(lines.length, 16);
  const additions = lines.filter(line => !LEGACY_13.includes(line));
  assert.equal(additions.length, 3); // NOT 1 — this is the invariant the 409 broke
  for (const line of additions) {
    assert.match(line, /\b(?:19|20)\d{2}\b/); // year survived
    assert.match(line, /biblionumber=\d+|doi\.org|https?:\/\//); // URL survived
  }
  // R1 control: a full-path canonical cell replacing an empty field.
  const r1Cell = canonicalizeWholeReferenceCell(NEW_3.concat(LEGACY_13.slice(0, 8)).join("\n"));
  assert.equal(count(r1Cell, /<li>/g), 11);
  assert.equal(citationLinesFromReferenceText(r1Cell).length, 11);
});

test("§60 idempotency and full/segment paths unchanged", () => {
  const once = canonicalizeWholeReferenceCell(NEW_3.join("\n"));
  assert.equal(canonicalizeWholeReferenceCell(once), once);
  assert.equal(canonicalizeWholeReferenceCell(""), "");
  // Full path's plain helper still canonicalizes; canonical cell is a no-op.
  assert.equal(count(canonicalizeWholeReferenceCell(NEW_3.join("\n")), /<li>/g), 3);
});

test("§60 ordinary prose/history fields stay byte-identical; rubric co-exists in one batch", () => {
  const prose = "<p>This is a plain history field. Keep it exactly as authored.</p>";
  const rubric = orphanBlock("MIDTERM PROJECT RUBRIC");
  const groups = [
    { targetSection: "course_history", changes: { values: [{ value: prose }] } },
    { targetSection: "course_assessment_measures", changes: { values: [{ value: rubric }] } },
  ];
  const structure = { variables: [
    { name: "course_history", exampleContent: null },
    { name: "course_assessment_measures", exampleContent: "Criteria | Rating" },
  ], loops: [] };
  normalizeOperationGroupsFormatting(groups, {}, structure);
  assert.equal(groups[0].changes.values[0].value, prose);
  const rubricOut = groups[1].changes.values[0].value;
  assert.equal(count(rubricOut, /<table>/g), 1);
  assert.match(rubricOut, /text-align:\s*center/);
  assert.match(rubricOut, /<p style="text-align:center"><strong>MIDTERM PROJECT RUBRIC<\/strong><\/p><table><thead>/);
});

test("§60 apply writes a canonical whole cell verbatim (no escaping); legacy plain value still appends", () => {
  const def = { name: "suggested_additional_references", semantic: { id: "ref-uuid", role: "references", confirmed: true }, binding: "references" };
  const structure = { variables: [{ ...def, ...refEntry("suggested_additional_references") }], loops: [] };
  const baselineCell = LEGACY_13.join("\n"); // legacy plain cell (pre-§58 shape)
  const doc = buildOperationDocument({ contents: { suggested_additional_references: baselineCell }, structure, keys: ["suggested_additional_references"] });
  const target = [...doc.targets.values()].find(t => t.kind === "text");
  const op = { id: "op-1", kind: "insert_text", targetId: target.id, selectionIds: [], anchorId: null, findText: null, mark: null, listType: null, count: 3, position: "after", instruction: "Insert selected books", dependsOn: [] };
  const auth = { targetSection: "suggested_additional_references", definition: def, operations: [op] };
  // Canonical whole-cell payload -> written verbatim.
  const canonical = canonicalizeWholeReferenceCell(LEGACY_13.concat(NEW_3).join("\n"));
  const applied = applyOperationGroup(baselineCell, auth, { values: [{ operationId: op.id, value: { text: canonical, marks: [] } }] }, structure);
  assert.equal(count(applied, /<li>/g), 16);
  assert.equal(count(applied, /&lt;ul/g), 0); // never escaped into text
  assert.equal(count(applied, /<strong>Books<\/strong>/g), 1);
  // Legacy plain payload -> unchanged plain append behavior.
  const legacyApplied = applyOperationGroup(baselineCell, auth, { values: [{ operationId: op.id, value: NEW_3.join("\n") }] }, structure);
  assert.equal(citationLinesFromReferenceText(legacyApplied).length, 16);
  assert.equal(count(legacyApplied, /&lt;ul/g), 0);
});

test("§60 export parser sees the canonical books list written by the bounded path", () => {
  const canonical = canonicalizeWholeReferenceCell(NEW_3.join("\n"));
  const paragraphs = parseHtmlToParagraphs(canonical);
  // The export parser renders each <li> as a bulleted run ("• …"), not a list node.
  const bulletRuns = paragraphs.flatMap(paragraph => (paragraph.runs ?? []).map(run => run.text ?? ""));
  assert.ok(bulletRuns.some(text => text.includes("•") && text.includes("Sharma")), JSON.stringify(paragraphs).slice(0, 400));
  assert.ok(JSON.stringify(paragraphs).includes("biblionumber=11275"));
});
