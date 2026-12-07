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
  appendReferenceGroups,
  groupHeading,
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

// --- §58: full-mode plain-text references -> canonical Books list -----------

const FULL_MODE_REFERENCES = [
  "Bhardwaj, Akash. 2021. Computer fundamentals. Random Publications. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11288.",
  "Sharma, Ritika. 2024. Internet and web technologies. Wisdom Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=31032.",
  "3G E.-Learning. 2019. Computer systems and networking technology. 3G E-Learning. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=28069.",
].join("\n");
const BOOKS_SHAPED_EXAMPLE = "Books\n" + "Michael T. Kalkbrenne. 2021. A Practical Guide to Instrument Development and Validation. CSPC Press. ".repeat(4);
const referenceEntry = { name: "suggested_additional_references", exampleContent: BOOKS_SHAPED_EXAMPLE, resourceContent: "references" };

test("§58: plain-text full-mode references become the exact canonical Books list at the shared choke point", () => {
  const result = { suggested_additional_references: FULL_MODE_REFERENCES };
  normalizeDeterministicOutputFormatting([referenceEntry], result);
  const out = result.suggested_additional_references;
  const expected = BOOKS_HEADING + "\n" + LIST_OPEN +
    FULL_MODE_REFERENCES.split("\n").map(bookItem).join("") + LIST_CLOSE;
  assert.equal(out, expected);
  assert.equal((out.match(/<ul\b/g) ?? []).length, 1);
  assert.equal((out.match(/data-list-style="disc"/g) ?? []).length, 1);
  assert.equal((out.match(/<li>/g) ?? []).length, 3);
  assert.match(out, /<strong>Books<\/strong>/);
  for (const citation of FULL_MODE_REFERENCES.split("\n")) {
    assert.equal(out.includes(bookItem(citation)), true, citation);
  }
  for (const title of ["Computer fundamentals", "Internet and web technologies", "Computer systems and networking technology"]) {
    assert.equal(out.includes(title), true, title);
  }
  for (const year of ["2021", "2024", "2019"]) assert.match(out, new RegExp(`\\b${year}\\b`));
});

test("§58: an already-canonical cell (segment path) is byte-identical through the choke point", () => {
  const result = { suggested_additional_references: ITA315_CELL };
  normalizeDeterministicOutputFormatting([referenceEntry], result);
  assert.equal(result.suggested_additional_references, ITA315_CELL);
  // A second pass is still a zero-byte no-op.
  normalizeDeterministicOutputFormatting([referenceEntry], result);
  assert.equal(result.suggested_additional_references, ITA315_CELL);
});

test("§58: any cell already carrying a <ul> is left byte-identical (idempotent guard)", () => {
  const bareList = "<ul><li>Some Author. 2020. A title. Press.</li></ul>";
  const result = { suggested_additional_references: bareList };
  normalizeDeterministicOutputFormatting([referenceEntry], result);
  assert.equal(result.suggested_additional_references, bareList);
});

test("§58: reference canonicalization and rubric normalization are cross-field isolated", () => {
  const result = {
    suggested_additional_references: FULL_MODE_REFERENCES,
    course_assessment_measures: RUBRIC_TABLE,
    grading_system: RUBRIC_TABLE,
  };
  normalizeDeterministicOutputFormatting([
    referenceEntry,
    { name: "course_assessment_measures", exampleContent: "Criteria | Rating" },
    { name: "grading_system", exampleContent: null },
  ], result);
  assert.match(result.suggested_additional_references, /data-list-style="disc"/);
  assert.match(result.course_assessment_measures, /text-align:center/);
  assert.equal(result.grading_system, RUBRIC_TABLE);
});

test("§58: a weekly plain-text reference cell (no Books-shaped example) is left byte-identical", () => {
  const weekly = "Week 1: Computer fundamentals\nWeek 2: Internet technologies";
  const result = { weekly_references: weekly };
  normalizeDeterministicOutputFormatting([
    { name: "weekly_references", exampleContent: "Week 1: sample\nWeek 2: sample" },
  ], result);
  assert.equal(result.weekly_references, weekly);
});

// --- structured bibliography subgroup headings -------------------------------

test("appendReferenceGroups renders a label as <p><span><strong>label</strong></span></p> plus its <ul> entries", () => {
  const entry = "Commission on Higher Education. (n.d.). https://ched.gov.ph/";
  const out = appendReferenceGroups("", [{ label: "Professional Organizations and Standards", entries: [entry] }]);
  assert.equal(
    out,
    groupHeading("Professional Organizations and Standards") + "\n" + LIST_OPEN + bookItem(entry) + LIST_CLOSE,
  );
  assert.match(out, /^<p style="text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1\.15"><span><strong>Professional Organizations and Standards<\/strong><\/span><\/p>\n<ul /);
  assert.equal((out.match(/<li>/g) ?? []).length, 1);
});

test("appendReferenceGroups appends to an existing category list by normalized label, not Books", () => {
  const addedEntry = "IEEE Computer Society. (n.d.). https://www.computer.org/";
  const after = appendReferenceGroups(ITA315_CELL, [
    { label: "  professional organizations and standards ", entries: [addedEntry] },
  ]);
  const addedItem = bookItem(addedEntry);
  assert.equal(after.replace(addedItem, ""), ITA315_CELL);
  const lists = bookLists(after);
  assert.equal(lists.length, 4);
  assert.equal(lists[0], bookLists(ITA315_CELL)[0], "Books list is untouched");
  assert.equal(lists[1].includes(addedItem), true, "appended to Professional Organizations list");
});

test("appendReferenceGroups creates a new category after the last existing category with exact baseline separator bytes", () => {
  const addedEntry = "OER Commons. (n.d.). https://www.oercommons.org/";
  const after = appendReferenceGroups(ITA315_CELL, [
    { label: "Open Educational Resources", entries: [addedEntry] },
  ]);
  const expectedNewBlock = "\n" + groupHeading("Open Educational Resources") + "\n" + LIST_OPEN + bookItem(addedEntry) + LIST_CLOSE;
  assert.equal(after, ITA315_CELL + expectedNewBlock);
  assert.ok(after.includes(LIST_CLOSE + expectedNewBlock), "no empty spacer paragraph between </ul> and new heading");
  const lists = bookLists(after);
  assert.equal(lists.length, 5);
  assert.equal(lists[0], bookLists(ITA315_CELL)[0], "Books list is untouched");
  assert.equal(lists[3], bookLists(ITA315_CELL)[3], "existing last category is untouched");
  assert.equal(lists[4].includes(bookItem(addedEntry)), true);
});
