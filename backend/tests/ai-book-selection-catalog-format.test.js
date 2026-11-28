"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  composeCatalogCitation: lookupCitation,
  tableOfContentsPreview,
  sourceTagsOf,
} = require("../src/modules/book-lookup/utils/citation-format");
const { composeCatalogCitation: aiCitation, formatCatalogBooks } = require("../src/modules/ai/references/catalog-format");
const { formatBookForSearch } = require("../src/modules/book-lookup");
const { resolveCitationRegistry } = require("../src/modules/ai/references/citation-registry");

// A book a faculty member adds by hand must render the same bibliography line
// the AI pipeline writes into Section VI. The verifier resolves Section VI
// lines back to catalog records by matching this rendering, so any drift
// between the two formatters would silently mark hand-added references as
// ungrounded.
test("the search-panel citation formatter renders exactly what the AI pipeline renders", () => {
  const cases = [
    { id: "b1", title: "Computer fundamentals", publishYear: 2021, authors: [{ name: "Pradeep K. Sinha" }], publisher: "BPB", sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=123"] },
    { id: "b2", title: "Operating systems", publishYear: 2019, authors: [{ name: "A" }, { name: "B" }], publisher: null, sourceUrls: null, rawData: { doi: "10.1234/abc.def" } },
    { id: "b3", title: "Untitled work", publishYear: null, authors: [], publisher: "Some Press", sourceUrls: [] },
    { id: "b4", title: "Networks and communications.", publishYear: 2023, authors: [{ name: "Tanenbaum" }], publisher: "Pearson", sourceUrls: ["https://example.org/book"] },
  ];
  for (const book of cases) {
    assert.equal(lookupCitation(book), aiCitation(book), `citation mismatch for ${book.id}`);
  }
});

test("citation rendering tolerates string authors and DOI-only records", () => {
  assert.equal(
    lookupCitation({ title: "Systems", publishYear: 2020, authors: ["Doe, J."], publisher: "Press", rawData: { DOI: "10.1/x" } }),
    "Doe, J. 2020. Systems. Press. https://doi.org/10.1/x.",
  );
});

test("a localhost source URL never wins over the public OPAC link", () => {
  const book = {
    id: "b33863",
    title: "Gender and development",
    publishYear: 2025,
    authors: [{ name: "Simpas, Jeanette J." }],
    publisher: "Lorimar Publishing Inc.",
    sourceUrls: [
      "http://127.0.0.1:8788/cgi-bin/koha/opac-detail.pl?biblionumber=33863",
      "https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=33863",
    ],
    sourceTags: ["CSPC_LIBRARY"],
  };
  const expected = "Simpas, Jeanette J. 2025. Gender and development. Lorimar Publishing Inc. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=33863.";
  assert.equal(lookupCitation(book), expected);
  assert.equal(aiCitation(book), expected);
  const toolLine = formatCatalogBooks([book]);
  assert.match(toolLine, /URL: https:\/\/library\.cspc\.edu\.ph\/cgi-bin\/koha\/opac-detail\.pl\?biblionumber=33863/);
  assert.doesNotMatch(toolLine, /127\.0\.0\.1|localhost/);
});

test("a localhost-only source URL is omitted, and a DOI is used instead when present", () => {
  const localOnly = {
    id: "b33863",
    title: "Gender and development",
    publishYear: 2025,
    authors: [{ name: "Simpas, Jeanette J." }],
    publisher: "Lorimar Publishing Inc.",
    sourceUrls: ["http://127.0.0.1:8788/cgi-bin/koha/opac-detail.pl?biblionumber=33863"],
  };
  const withoutLink = "Simpas, Jeanette J. 2025. Gender and development. Lorimar Publishing Inc.";
  assert.equal(lookupCitation(localOnly), withoutLink);
  assert.equal(aiCitation(localOnly), withoutLink);
  assert.doesNotMatch(formatCatalogBooks([localOnly]), /127\.0\.0\.1|localhost/);

  const withDoi = { ...localOnly, rawData: { doi: "10.1234/gad.2025" } };
  assert.equal(
    lookupCitation(withDoi),
    "Simpas, Jeanette J. 2025. Gender and development. Lorimar Publishing Inc. https://doi.org/10.1234/gad.2025.",
  );
  assert.equal(lookupCitation(withDoi), aiCitation(withDoi));
});

test("citation rendering strips catalog-field trailing separators", () => {
  // Live defect: the catalog stores publisher "Willford Press," and the
  // rendered line read "... Willford Press,. https://..." — a malformed
  // mid-line that re-verification could not trust.
  const book = { id: "b5", title: "Computer networking", publishYear: 2020, authors: [{ name: "Byrne, Paxton" }],
    publisher: "Willford Press,", sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=13230"] };
  const expected = "Byrne, Paxton. 2020. Computer networking. Willford Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=13230.";
  assert.equal(lookupCitation(book), expected);
  assert.equal(lookupCitation(book), aiCitation(book));
});

test("catalog preview helpers degrade safely on missing or malformed columns", () => {
  assert.deepEqual(tableOfContentsPreview({ rawData: null }), []);
  assert.deepEqual(tableOfContentsPreview({ rawData: { tableOfContents: "not-an-array" } }), []);
  assert.deepEqual(
    tableOfContentsPreview({ rawData: { tableOfContents: ["Unit 1", "  ", "Unit 2"] } }),
    ["Unit 1", "Unit 2"],
  );
  assert.deepEqual(sourceTagsOf({ sourceTags: null }), []);
  assert.deepEqual(sourceTagsOf({ sourceTags: ["CSPC_LIBRARY", 7] }), ["CSPC_LIBRARY"]);
});

test("a search result carries everything the selection panel and the pipeline need", () => {
  const result = formatBookForSearch({
    id: "book_1",
    title: "Microsoft Office 365 step by step",
    subtitle: "Word, Excel, PowerPoint",
    publishYear: 2022,
    publisher: "Microsoft Press",
    isbn13: "9780137464500",
    sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=987"],
    description: "Covers word processing, spreadsheets and presentation software.",
    rawData: { tableOfContents: ["Word processing", "Spreadsheets", "Presentations"] },
    authors: [{ name: "Joan Lambert" }],
  });
  assert.equal(result.id, "book_1");
  assert.equal(result.subtitle, "Word, Excel, PowerPoint");
  assert.deepEqual(result.authors, ["Joan Lambert"]);
  assert.equal(result.year, 2022);
  assert.deepEqual(result.sourceTags, ["CSPC_LIBRARY"]);
  assert.deepEqual(result.tableOfContents, ["Word processing", "Spreadsheets", "Presentations"]);
  assert.match(result.description, /word processing/);
  // The rendered line is the canonical bibliography form, not a summary.
  assert.match(result.citation, /Joan Lambert\. 2022\. Microsoft Office 365 step by step\. Microsoft Press\. https:\/\/library\.cspc\.edu\.ph/);
});

test("a hand-added reference line resolves back to its catalog record", async context => {
  const book = {
    id: "book_2",
    title: "Computer networks and communications",
    publishYear: 2021,
    publisher: "Campus Press",
    sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=555"],
    sourceTags: ["CSPC_LIBRARY"],
    authors: [{ name: "Andrew Tanenbaum" }],
  };
  const line = formatBookForSearch(book).citation;
  // The registry resolves identities through the book-lookup barrel; stand in
  // for the catalog lookup with the record the search handed the instructor.
  const bookLookup = require("../src/modules/book-lookup");
  context.mock.method(bookLookup, "resolveCatalogCandidates", async () => [book]);
  const resolved = await resolveCitationRegistry(line, [book]);
  assert.equal(resolved.byLine.get(line)?.id, "book_2");
  // The rendered line is exactly the canonical citation the registry expects,
  // which is what makes a hand-added reference verifiable rather than suspect.
  assert.equal(resolved.books.length, 1);
});
