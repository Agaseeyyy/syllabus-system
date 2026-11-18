"use strict";

// §51 — deterministic output formatting. ITA315_CELL is the EXACT
// SELECT-verified suggested_additional_references cell of ITA 315
// (cmwh9364l0000emsevbuas6vs) in syllabus_catalog_prod_clone_20261103.
// It is a JSON string literal so every byte (including &amp; and newlines)
// is preserved verbatim.

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  BOOKS_HEADING,
  LIST_OPEN,
  LIST_CLOSE,
  bookItem,
  escapeHtml,
  isFormattedReferencesCell,
  booksListEndOffset,
  appendBooksToReferences,
  normalizeRubricTableAlignment,
} = require("../src/modules/ai/references/reference-html");
const {
  citationLinesFromReferenceText,
  updateBibliographyText,
} = require("../src/modules/ai/references/citation-matching");
const { appendReferences } = require("../src/modules/ai/generation/html-adapters");
const { citationCellHash } = require("../src/modules/ai/references/topic-citation-bindings");
const { normalizeDeterministicOutputFormatting } = require("../src/modules/ai/generation/reference-postprocess");


const ITA315_CELL = "<p style=\"text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15\"><span><strong>Books</strong></span></p>\n<ul data-list-style=\"disc\" data-list-indent=\"36\" data-list-hanging=\"18\" style=\"--list-indent:36pt;--list-hanging:18pt\"><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Leedy, P. D., &amp; Ormrod, J. E. (2021). Practical research: Planning and design (12th ed.). Pearson.</span></p></li><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Hair, J. F., Black, W. C., Babin, B. J., &amp; Anderson, R. E. (2019). Multivariate data analysis (8th ed.). Cengage Learning.</span></p></li><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Sekaran, U., &amp; Bougie, R. (2019). Research methods for business: A skill-building approach (8th ed.). Wiley.</span></p></li><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Yin, R. K. (2018). Case study research and applications: Design and methods (6th ed.). SAGE Publications.</span></p></li><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Patton, M. Q. (2015). Qualitative research &amp; evaluation methods (4th ed.). SAGE Publications.</span></p></li><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Punch, K. F. (2014). Introduction to social research: Quantitative and qualitative approaches (3rd ed.). SAGE Publications.</span></p></li></ul>\n<p style=\"text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15\"></p>\n<p style=\"text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15\"><span><strong>Professional Organizations and Standards</strong></span></p>\n<ul data-list-style=\"disc\" data-list-indent=\"36\" data-list-hanging=\"18\" style=\"--list-indent:36pt;--list-hanging:18pt\"><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Commission on Higher Education. (n.d.). Policies, standards, and guidelines. https://ched.gov.ph/</span></p></li><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Committee on Publication Ethics. (n.d.). COPE guidelines. https://publicationethics.org/</span></p></li><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>National Privacy Commission. (n.d.). Data Privacy Act resources. https://privacy.gov.ph/</span></p></li></ul>\n<p style=\"text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15\"></p>\n<p style=\"text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15\"><span><strong>Scholarly Databases and Digital Libraries</strong></span></p>\n<ul data-list-style=\"disc\" data-list-indent=\"36\" data-list-hanging=\"18\" style=\"--list-indent:36pt;--list-hanging:18pt\"><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Directory of Open Access Journals (DOAJ). https://doaj.org/</span></p></li><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>ERIC. https://eric.ed.gov/</span></p></li><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Semantic Scholar. https://www.semanticscholar.org/</span></p></li><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Taylor &amp; Francis Online. https://www.tandfonline.com/</span></p></li><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Wiley Online Library. https://onlinelibrary.wiley.com/</span></p></li></ul>\n<p style=\"text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15\"></p>\n<p style=\"text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15\"><span><strong>Research and Academic Writing Tools</strong></span></p>\n<ul data-list-style=\"disc\" data-list-indent=\"36\" data-list-hanging=\"18\" style=\"--list-indent:36pt;--list-hanging:18pt\"><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>EndNote. https://endnote.com/</span></p></li><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Zotero. https://www.zotero.org/</span></p></li><li><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1\"><span>Grammarly. https://www.grammarly.com/</span></p></li></ul>";

const NEW_CITATION = "Reeves, M. 2026. Deterministic output formatting. CSPC Press.";
const CANONICAL_BOOKS = [
  "Leedy, P. D., & Ormrod, J. E. (2021). Practical research: Planning and design (12th ed.). Pearson.",
  "Hair, J. F., Black, W. C., Babin, B. J., & Anderson, R. E. (2019). Multivariate data analysis (8th ed.). Cengage Learning.",
  "Sekaran, U., & Bougie, R. (2019). Research methods for business: A skill-building approach (8th ed.). Wiley.",
  "Yin, R. K. (2018). Case study research and applications: Design and methods (6th ed.). SAGE Publications.",
  "Patton, M. Q. (2015). Qualitative research & evaluation methods (4th ed.). SAGE Publications.",
  "Punch, K. F. (2014). Introduction to social research: Quantitative and qualitative approaches (3rd ed.). SAGE Publications.",
];

const bookLists = (html) => [...html.matchAll(/<ul\b[^>]*>[\s\S]*?<\/ul>/g)].map((match) => match[0]);

// --- FIX A: F0 invariants 1-5 ------------------------------------------------

test("F0 invariant 1: <strong>Books</strong> occurs exactly once, byte-equal to the canonical heading", () => {
  assert.equal((ITA315_CELL.match(/<strong>Books<\/strong>/g) ?? []).length, 1);
  assert.equal(
    BOOKS_HEADING,
    '<p style="text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15"><span><strong>Books</strong></span></p>',
  );
  assert.equal(ITA315_CELL.split("\n")[0], BOOKS_HEADING);
  assert.equal(LIST_OPEN, '<ul data-list-style="disc" data-list-indent="36" data-list-hanging="18" style="--list-indent:36pt;--list-hanging:18pt">');
  assert.equal(LIST_CLOSE, "</ul>");
});

test("F0 invariant 2: exactly one Books <ul> follows the heading; every entry is <li><p><span>", () => {
  assert.equal(isFormattedReferencesCell(ITA315_CELL), true);
  assert.equal(typeof booksListEndOffset(ITA315_CELL), "number");
  const result = appendBooksToReferences(ITA315_CELL, [NEW_CITATION]);
  const lists = bookLists(result);
  assert.equal(lists.length, 4); // Books + 3 category groups (unchanged)
  const booksList = lists[0];
  assert.equal((booksList.match(/<ul\b/g) ?? []).length, 1);
  const items = [...booksList.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((match) => match[1]);
  assert.equal(items.length, 7); // 6 baseline books + 1 added
  for (const item of items) {
    assert.match(item, /^<p style="text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1"><span>[\s\S]*?<\/span><\/p>$/);
  }
});

test("F0 invariant 3: canonical citations occur exactly once and only inside <li>", () => {
  for (const citation of CANONICAL_BOOKS) {
    const escaped = escapeHtml(citation);
    assert.equal(ITA315_CELL.split(escaped).length - 1, 1, citation);
    assert.equal(ITA315_CELL.includes(bookItem(citation)), true, citation);
  }
  assert.equal((ITA315_CELL.match(/<li>/g) ?? []).length, 17);
});

test("F0 invariant 4: after.replace(addedItems, '') === before (zero other byte changes)", () => {
  const addedItems = bookItem(NEW_CITATION);
  const after = appendBooksToReferences(ITA315_CELL, [NEW_CITATION]);
  assert.equal(after.replace(addedItems, ""), ITA315_CELL);
  assert.equal(bookLists(after).at(-1), bookLists(ITA315_CELL).at(-1));
});

test("F0 invariant 5: citationLinesFromReferenceText read path and hash stay consistent", () => {
  const beforeLines = citationLinesFromReferenceText(ITA315_CELL);
  const after = appendBooksToReferences(ITA315_CELL, [NEW_CITATION]);
  const afterLines = citationLinesFromReferenceText(after);
  assert.equal(beforeLines.length, 20);
  assert.equal(afterLines.length, beforeLines.length + 1);
  assert.equal(afterLines.filter((line) => line === NEW_CITATION).length, 1);
  for (const line of beforeLines) assert.equal(afterLines.includes(line), true);
  assert.notEqual(citationCellHash(after), citationCellHash(ITA315_CELL));
  assert.equal(citationCellHash(after.replace(bookItem(NEW_CITATION), "")), citationCellHash(ITA315_CELL));
});

// --- FIX A: writer paths -----------------------------------------------------

test("F0: an empty cell gets the byte-exact baseline wrapper", () => {
  const result = appendBooksToReferences("", [NEW_CITATION]);
  assert.equal(result, BOOKS_HEADING + "\n" + LIST_OPEN + bookItem(NEW_CITATION) + LIST_CLOSE);
});

test("F0: a plain-text cell is wrapped into the Books list", () => {
  const result = appendBooksToReferences("Old Author. 2020. An old book. Press.\nSecond Author. 2021. Another book. Press.", [NEW_CITATION]);
  assert.equal(result.startsWith(BOOKS_HEADING + "\n" + LIST_OPEN), true);
  assert.equal(result.endsWith(LIST_CLOSE), true);
  assert.equal((result.match(/<li>/g) ?? []).length, 3);
  assert.equal(result.includes(bookItem(NEW_CITATION)), true);
});

test("F3: appendReferences targets the Books list of a formatted cell and does not throw", () => {
  const result = appendReferences(ITA315_CELL, [NEW_CITATION]);
  assert.equal(result.replace(bookItem(NEW_CITATION), ""), ITA315_CELL);
  assert.equal(bookLists(result)[0].includes(NEW_CITATION), true);
  assert.equal(bookLists(result).at(-1).includes(NEW_CITATION), false);
});

test("F3: updateBibliographyText targets the Books list, not the last <ul>", () => {
  const added = updateBibliographyText(ITA315_CELL, { add: [NEW_CITATION] });
  assert.equal(added.replace(bookItem(NEW_CITATION), ""), ITA315_CELL);
  assert.equal(bookLists(added)[0].includes(NEW_CITATION), true);
  assert.equal(bookLists(added).at(-1).includes(NEW_CITATION), false);
  const removed = updateBibliographyText(added, { remove: [NEW_CITATION] });
  assert.equal(removed, ITA315_CELL);
});

// --- FIX B: rubric table alignment -------------------------------------------

const RUBRIC_TABLE =
  '<p><strong>Midterm Rubric</strong></p><table><thead><tr><th>Criteria</th><th>Rating</th></tr>' +
  '<tr><th>20</th><th>15</th></tr></thead><tbody><tr><td><strong>Topic Selection</strong></td>' +
  '<td>Describes the topic in complete detail.</td></tr></tbody></table>';

test("FIX B: normalizer centers header cells and numeric score cells only", () => {
  const out = normalizeRubricTableAlignment(RUBRIC_TABLE);
  const cells = [...out.matchAll(/<(th|td)(?=[\s>])([^>]*)>([\s\S]*?)<\/\1>/g)];
  assert.equal(cells.length, 6);
  for (const match of cells.slice(0, 4)) assert.match(match[2], /text-align:\s*center/);
  for (const match of cells.slice(4)) assert.doesNotMatch(match[2], /text-align:\s*center/);
  assert.match(out, /<th style="text-align:center">Criteria<\/th>/);
  assert.match(out, /<td><strong>Topic Selection<\/strong><\/td>/);
});

test("FIX B: a table with text-only cells keeps its text alignment unchanged", () => {
  const html = '<table><tr><th>Criteria</th></tr><tr><td style="text-align:justify">A long prose descriptor that is not numeric.</td></tr></table>';
  const out = normalizeRubricTableAlignment(html);
  assert.match(out, /<th style="text-align:center">Criteria<\/th>/);
  assert.match(out, /<td style="text-align:justify">A long prose descriptor that is not numeric\.<\/td>/);
});

test("FIX B: entry-level gate skips non-rubric / no-example fields", () => {
  const result = {
    course_assessment_measures: RUBRIC_TABLE,
    grading_system: RUBRIC_TABLE,
    other_section: RUBRIC_TABLE,
  };
  normalizeDeterministicOutputFormatting([
    { name: "course_assessment_measures", exampleContent: "Criteria | Rating" },
    { name: "grading_system", exampleContent: null },
    { name: "other_section", exampleContent: null },
  ], result);
  assert.match(result.course_assessment_measures, /text-align:center/);
  assert.equal(result.grading_system, RUBRIC_TABLE);
  assert.equal(result.other_section, RUBRIC_TABLE);
});

test("FIX B: a rubric field with no table is left byte-identical", () => {
  const html = "<p>No table in this field.</p>";
  assert.equal(normalizeRubricTableAlignment(html), html);
});
