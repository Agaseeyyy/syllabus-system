"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { renderAdditionalReferenceViews } = require("../src/modules/ai/generation/additional-reference-view");
const { canonicalCitation } = require("../src/modules/ai/references/citation-registry");
const { citationLinesFromReferenceText } = require("../src/modules/ai/references/citation-matching");
const { KOHA_MIN_CITES } = require("../src/modules/ai/references/constants");

test("additional views select an assessed subset and preserve mixed categories without a weekly-source union", async () => {
  const books = ["CPU", "RAM"].map((title, index) => ({ id: `book-${index}`, title, publisher: "Campus Press", publishYear: 2026,
    sourceTags: ["CSPC_LIBRARY"], authors: [], sourceUrls: [] }));
  const original = "<h4>Organizations</h4><ul><li>Institutional research office</li></ul><h4>Writing tools</h4><ul><li>Zotero</li></ul>";
  const result = { additional: original, plan: [{ topic: "CPU and RAM", refs: books.map(canonicalCitation).join("\n") }] };
  const planBefore = structuredClone(result.plan);
  const evidence = {};
  const events = [];
  let calls = 0;
  await renderAdditionalReferenceViews({ keys: ["additional"], result,
    structure: { variables: [{ name: "additional", label: "Suggested Additional References" }] },
    citationPlans: new Map([["plan", { selectedBooks: books, mappings: [] }]]), referenceEvidenceByKey: evidence, onEvent: (...args) => events.push(args),
    callModel: async options => {
      calls++;
      assert.deepEqual(options.tools, {});
      assert.match(options.systemPrompt, /not an exhaustive weekly bibliography/);
      assert.equal(JSON.parse(options.syllabusPrompt).candidates.length, 2);
      return { selections: [{ key: "additional", bookIds: [books[1].id] }] };
    },
  });
  assert.equal(calls, 1);
  assert.ok(result.additional.startsWith(original));
  assert.deepEqual(citationLinesFromReferenceText(result.additional), [canonicalCitation(books[1])]);
  assert.deepEqual(evidence.additional, [{ bookId: books[1].id, renderedCitation: canonicalCitation(books[1]) }]);
  assert.deepEqual(result.plan, planBefore);
  assert.ok(events.some(([, message]) => message.includes(`1/${KOHA_MIN_CITES} identified campus books`)));
});

test("strict guard rejects invented or duplicate IDs and extra renderer output before mutation", async () => {
  const book = { id: "cpu", title: "CPU", sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] };
  for (const selection of [
    { selections: [{ key: "additional", bookIds: ["invented"] }] },
    { selections: [{ key: "additional", bookIds: [book.id, book.id] }] },
    { selections: [{ key: "additional", bookIds: [book.id], text: "Fabricated citation" }] },
    { selections: [] },
  ]) {
    const result = { additional: "", plan: [] };
    const evidence = {};
    await assert.rejects(renderAdditionalReferenceViews({ keys: ["additional"], result, structure: { variables: [] },
      citationPlans: new Map([["plan", { selectedBooks: [book], mappings: [] }]]), referenceEvidenceByKey: evidence,
      guardEnv: "strict", callModel: async () => selection,
    }));
    assert.deepEqual(result, { additional: "", plan: [] });
    assert.deepEqual(evidence, {});
  }
});

test("strict guard enforces combined unique book limits without counting institutional entries", async () => {
  const books = Array.from({ length: 16 }, (_, index) => ({ id: `b-${index}`, title: `Computing volume ${index}`, publisher: "Campus Press",
    publishYear: 2026, authors: [], sourceTags: ["CSPC_LIBRARY"], sourceUrls: [] }));
  const result = { first: "", second: "" };
  const evidence = {};
  await assert.rejects(renderAdditionalReferenceViews({ keys: ["first", "second"], result, structure: { variables: [] },
    citationPlans: new Map([["plan", { selectedBooks: books, mappings: [] }]]), referenceEvidenceByKey: evidence, guardEnv: "strict",
    callModel: async () => ({ selections: [{ key: "first", bookIds: books.slice(0, 8).map(book => book.id) },
      { key: "second", bookIds: books.slice(8).map(book => book.id) }] }),
  }), /combined additional-reference views exceed/);
  assert.deepEqual(result, { first: "", second: "" });
  assert.deepEqual(evidence, {});

  const institutional = "<h4>References</h4><ul><li>Institutional policy guide for student researchers</li></ul>";
  result.first = institutional;
  await renderAdditionalReferenceViews({ keys: ["first"], result, structure: { variables: [] },
    citationPlans: new Map([["plan", { selectedBooks: books.slice(0, 15), mappings: [] }]]), referenceEvidenceByKey: evidence,
    callModel: async () => ({ selections: [{ key: "first", bookIds: books.slice(0, 15).map(book => book.id) }] }),
  });
  assert.ok(result.first.includes("Institutional policy guide"));
  assert.equal(evidence.first.length, 15);
});

test("strict guard rejects a sixth supplementary book and never drops authored entries", async () => {
  const books = Array.from({ length: 6 }, (_, index) => ({ id: `s-${index}`, title: `Methods volume ${index}`, sourceTags: ["OAPEN"], sourceUrls: [] }));
  const result = { additional: "<h4>Tools</h4><p>Zotero</p>" };
  const before = structuredClone(result);
  await assert.rejects(renderAdditionalReferenceViews({ keys: ["additional"], result, structure: { variables: [] },
    citationPlans: new Map([["plan", { selectedBooks: books, mappings: [] }]]), referenceEvidenceByKey: {}, guardEnv: "strict",
    callModel: async () => ({ selections: [{ key: "additional", bookIds: books.map(book => book.id) }] }),
  }), /exceeds the book limits/);
  assert.deepEqual(result, before);
});

test("an empty assessed pool preserves categories without another model call", async () => {
  const result = { additional: "<h4>Tools</h4><p>Zotero</p>" };
  const before = structuredClone(result);
  await renderAdditionalReferenceViews({ keys: ["additional"], result, structure: { variables: [] }, citationPlans: new Map(), referenceEvidenceByKey: {},
    callModel: () => assert.fail("No assessed sources must not trigger discovery or model fabrication"),
  });
  assert.deepEqual(result, before);
});

test("additional views retain authored references and append only new exact records", async () => {
  const books = ["CPU", "RAM"].map((title, index) => ({ id: `book-${index}`, title, publisher: "Campus Press", publishYear: 2026,
    sourceTags: ["CSPC_LIBRARY"], authors: [], sourceUrls: [] }));
  const original = `<h4>Additional References</h4><ul><li>${canonicalCitation(books[0])}</li></ul><h4>Tools</h4><ul><li>Zotero</li></ul>`;
  const result = { additional: original };
  const evidence = { additional: [{ bookId: books[0].id, renderedCitation: canonicalCitation(books[0]) }] };
  await renderAdditionalReferenceViews({ keys: ["additional"], result, structure: { variables: [] },
    citationPlans: new Map([["plan", { selectedBooks: books, referenceBooks: [books[0]], mappings: [] }]]), referenceEvidenceByKey: evidence,
    callModel: async () => ({ selections: [{ key: "additional", bookIds: [books[1].id] }] }),
  });
  assert.deepEqual(citationLinesFromReferenceText(result.additional), books.map(canonicalCitation));
  assert.ok(result.additional.includes("<h4>Additional References</h4>"));
  assert.ok(result.additional.endsWith("<h4>Tools</h4><ul><li>Zotero</li></ul>"));
  assert.equal(evidence.additional.length, 2);
});
