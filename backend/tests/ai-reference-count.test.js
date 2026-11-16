"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { parseRequestedReferenceCount, referenceCountPolicy } = require("../src/modules/ai/references/reference-count");
const { countReferenceEntries, trimReferenceEntries } = require("../src/modules/ai/generation/reference-postprocess");
const { postProcessSectionReferences } = require("../src/modules/ai/generation/section-reference-postprocess");
const { composeCatalogCitation, formatCatalogBooks } = require("../src/modules/ai/references/catalog-format");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { KOHA_MIN_CITES } = require("../src/modules/ai/references/constants");

test("reference counts are parsed from add and replace instructions", () => {
  assert.deepEqual(parseRequestedReferenceCount("Add three recent, catalog-verified references about web development."), { count: 3, verb: "add" });
  assert.deepEqual(parseRequestedReferenceCount("Replace the suggested additional references with ten recent references."), { count: 10, verb: "replace" });
  assert.deepEqual(parseRequestedReferenceCount("Add one verified reference about deployment."), { count: 1, verb: "add" });
  assert.equal(parseRequestedReferenceCount("Update the references to recent sources."), null);
  assert.equal(parseRequestedReferenceCount("Do not change the existing references."), null);
  // A week label is not a reference count: a cell-scoped replace must not be
  // read as "replace the bibliography with 5 entries".
  assert.equal(parseRequestedReferenceCount("In the Learning Plan, replace only the Week 5 references cell with the selected book."), null);
  assert.equal(parseRequestedReferenceCount("Replace the Weeks 5-6 references cell with the selected book."), null);
  assert.equal(referenceCountPolicy({
    instruction: "In the Learning Plan, replace only the Week 5 references cell with the selected book.",
    referenceActions: ["replace"],
  }), null);
});

test("a replacement below the campus minimum is refused instead of silently normalized", () => {
  const policy = referenceCountPolicy({
    instruction: "Replace the suggested additional references with five recent, catalog-verified references about web development.",
    referenceActions: ["replace"],
  });
  assert.equal(policy.count, 5);
  assert.match(policy.conflict, /at least 6 verified CSPC references/);
  assert.match(policy.conflict, /Add 5 references to the existing list/);
});

test("policy-compatible counts are accepted", () => {
  assert.deepEqual(referenceCountPolicy({
    instruction: "Add three recent references about web development.",
    referenceActions: ["add"],
  }), { action: "add", count: 3 });
  assert.deepEqual(referenceCountPolicy({
    instruction: "Replace the references with six recent sources.",
    referenceActions: ["replace"],
  }), { action: "replace", count: KOHA_MIN_CITES });
  assert.equal(referenceCountPolicy({
    instruction: "Replace the references with five recent sources.",
    referenceActions: ["replace"],
  }).conflict.includes("at least 6"), true, "five remains below the campus minimum");
});

test("reference trimming keeps tools and removes only excess reference entries", () => {
  const html = [
    "<h4>Tools</h4><ul><li>Node.js</li><li>Express</li></ul>",
    "<h4>References</h4><ul>",
    "<li>Book A. 2020. Alpha. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=1.</li>",
    "<li>Book B. 2021. Beta. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=2.</li>",
    "<li>Book C. 2022. Gamma. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=3.</li>",
    "</ul>",
  ].join("");
  assert.equal(countReferenceEntries(html), 3);
  const trimmed = trimReferenceEntries(html, 2);
  assert.equal(countReferenceEntries(trimmed), 2);
  assert.match(trimmed, /Node\.js/);
  assert.match(trimmed, /Express/);
  assert.doesNotMatch(trimmed, /Book C/);
});

test("counts above the list cap are refused", () => {
  const policy = referenceCountPolicy({
    instruction: "Add sixteen recent references about web development.",
    referenceActions: ["add"],
  });
  assert.match(policy.conflict, /capped at 15/);
});

test("a requested count is refused when the catalog delivers nothing", async () => {
  const result = {
    suggested_additional_references:
      "<h4>References</h4><ul><li>Existing Book. 2019. Alpha. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=7.</li></ul>",
  };
  const warn = console.warn;
  console.warn = () => {};
  try {
    await assert.rejects(
      () => postProcessSectionReferences({
        result,
        structure: {
          variables: [{ name: "suggested_additional_references", semantic: { confirmed: true, role: "references" } }],
          loops: [],
        },
        toolTexts: [],
        instruction: "Replace the suggested additional references with ten recent references.",
        referenceActions: ["replace"],
        currentContents: { ...result },
        loops: [],
      }),
      /Only 0 verifiable references were available/,
    );
  } finally {
    console.warn = warn;
  }
});

test("a selected catalog record grounds a reference without a model lookup", async () => {
  const book = { id: "selected-office", title: "Office Productivity", publishYear: 2023,
    publisher: "Press", authors: [{ name: "A. Author" }], sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=123"] };
  const result = { references: `<p>${composeCatalogCitation(book)}</p>` };
  const referenceEvidenceByKey = {};
  const toolTexts = [];
  await postProcessSectionReferences({ result, referenceEvidenceByKey, selectedBooks: [book], toolTexts,
    citationRequest: defaultCitationRequest(), instruction: "", loops: [],
    structure: { variables: [{ name: "references", semantic: { confirmed: true, role: "references" } }], loops: [] },
    collectAnchoredOutlineTopicTexts: async () => [] });
  assert.match(result.references, /Office Productivity/);
  assert.equal(referenceEvidenceByKey.references?.[0]?.bookId, book.id);
  assert.deepEqual(toolTexts, [], "selected records are not recorded as lookup calls");
});

test("an excluded selected record cannot ground a reference", async () => {
  const book = { id: "excluded", title: "Excluded Book", publishYear: 2023,
    publisher: "Press", authors: [{ name: "A. Author" }], sourceTags: ["OPEN_ALEX"], sourceUrls: [] };
  const result = { references: `<p>${composeCatalogCitation(book)}</p>` };
  await postProcessSectionReferences({ result, selectedBooks: [book], toolTexts: [],
    citationRequest: { ...defaultCitationRequest(), allowedSourceTags: ["CSPC_LIBRARY"] }, instruction: "", loops: [],
    structure: { variables: [{ name: "references", semantic: { confirmed: true, role: "references" } }], loops: [] },
    collectAnchoredOutlineTopicTexts: async () => [] });
  assert.equal(result.references, "");
});

test("an exclusive refusal names the rejected reference line and the permitted selected book", async () => {
  const selected = { id: "selected-office", title: "Office Productivity", publishYear: 2023,
    publisher: "Press", authors: [{ name: "A. Author" }], sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=123"] };
  const other = { id: "other", title: "Unselected Office Book", publishYear: 2023,
    publisher: "Press", authors: [{ name: "B. Author" }], sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=456"] };
  const line = composeCatalogCitation(other);
  const result = { references: `<p>${line}</p>` };
  await assert.rejects(postProcessSectionReferences({ result, selectedBooks: [selected], exclusiveBooks: true,
    toolTexts: [formatCatalogBooks([selected, other])], citationRequest: defaultCitationRequest(), instruction: "", loops: [],
    structure: { variables: [{ name: "references", semantic: { confirmed: true, role: "references" } }], loops: [] },
    collectAnchoredOutlineTopicTexts: async () => [] }), error => {
    assert.equal(error.status, 422);
    assert.ok(error.message.includes(line), "the refused line is quoted");
    assert.match(error.message, /in "references" was refused because/);
    assert.match(error.message, /identity could not be resolved to an instructor-selected catalog record/);
    assert.match(error.message, /The instructor-selected books are "Office Productivity"\./);
    assert.ok(error.message.endsWith("No content was changed."));
    return true;
  });
});

test("exclusive reference-only grounding cannot introduce an unselected lookup record", async () => {
  const other = { id: "other", title: "Unselected Office Book", publishYear: 2023,
    publisher: "Press", authors: [{ name: "A. Author" }], sourceTags: ["CSPC_LIBRARY"],
    sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=456"] };
  const result = { references: `<p>${composeCatalogCitation(other)}</p>` };
  await assert.rejects(postProcessSectionReferences({ result, selectedBooks: [], exclusiveBooks: true, toolTexts: [formatCatalogBooks([other])],
    citationRequest: defaultCitationRequest(), instruction: "", loops: [],
    structure: { variables: [{ name: "references", semantic: { confirmed: true, role: "references" } }], loops: [] },
    collectAnchoredOutlineTopicTexts: async () => [] }), /which is not in the instructor-selected books|identity could not be resolved/);
});
