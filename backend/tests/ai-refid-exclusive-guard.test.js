"use strict";

// Exclusivity runs before the RefId selection flow expands [RefId:…] bullets
// into catalog citations. A bullet is not content: the repair pass resolves it,
// or drops an id the catalog does not know. The pre-repair gate must not judge
// the token, while the post-repair gate still refuses a final unselected line.

const test = require("node:test");
const assert = require("node:assert/strict");

const { postProcessSectionReferences } = require("../src/modules/ai/generation/section-reference-postprocess");
const { catalogRefId, formatCatalogBooks, composeCatalogCitation } = require("../src/modules/ai/references/catalog-format");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");

const SELECTED = {
  id: "cmu1l8hb902zuf18kkqey5d7g",
  title: "Researching information systems and computing",
  publishYear: 2022,
  publisher: "SAGE",
  authors: [{ name: "Briony J. Oates" }],
  sourceTags: ["CSPC_LIBRARY"],
  sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29748"],
};

const UNSELECTED = {
  id: "cmtsgcsps00cccz8k91qqk7ie",
  title: "Research methodology and quantitative techniques",
  publishYear: 2022,
  publisher: "Kaufman Press",
  authors: [{ name: "Donald Preston" }],
  sourceTags: ["CSPC_LIBRARY"],
  sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29239"],
};

const STRUCTURE = {
  variables: [{ name: "suggested_additional_references", semantic: { confirmed: true, role: "references" } }],
  loops: [],
};

function postProcess({ result, selectedBooks = [SELECTED], exclusiveBooks = true }) {
  return postProcessSectionReferences({
    result,
    structure: STRUCTURE,
    toolTexts: [formatCatalogBooks(selectedBooks)],
    selectedBooks,
    exclusiveBooks,
    citationRequest: defaultCitationRequest(),
    instruction: "",
    loops: [],
    currentContents: { suggested_additional_references: "" },
    collectAnchoredOutlineTopicTexts: async () => [],
  });
}

test("an exclusive references run accepts a selected-book RefId bullet and writes its citation", async () => {
  const result = { suggested_additional_references: `<ul><li>[RefId:${catalogRefId(SELECTED)}]</li></ul>` };
  await postProcess({ result });
  assert.match(result.suggested_additional_references, /Researching information systems and computing/);
  assert.doesNotMatch(result.suggested_additional_references, /\[RefId:/);
});

test("an invented RefId bullet is dropped by repair instead of refusing the run", async () => {
  const result = { suggested_additional_references: `<ul><li>[RefId:B${"0".repeat(64)}]</li></ul>` };
  await postProcess({ result });
  assert.doesNotMatch(result.suggested_additional_references, /\[RefId:/);
  assert.doesNotMatch(result.suggested_additional_references, /Research methodology and quantitative techniques/);
});

test("a categorized group heading is not treated as an unselected reference", async () => {
  const result = {
    suggested_additional_references: `<p><strong>Books</strong></p><p>${composeCatalogCitation(SELECTED)}</p>` +
      "<p><strong>Professional Organizations and Standards</strong></p>",
  };
  await postProcess({ result });
  assert.match(result.suggested_additional_references, /Researching information systems and computing/);
});

test("the guard still refuses a formatted citation for an unselected book", async () => {
  const result = { suggested_additional_references: `<p>${composeCatalogCitation(UNSELECTED)}</p>` };
  await assert.rejects(
    postProcess({ result }),
    (error) => {
      assert.equal(error.status, 422);
      assert.match(error.message, /in "suggested_additional_references" was refused because/);
      assert.match(error.message, /Research methodology and quantitative techniques/);
      assert.match(error.message, /No content was changed\./);
      return true;
    },
  );
});
