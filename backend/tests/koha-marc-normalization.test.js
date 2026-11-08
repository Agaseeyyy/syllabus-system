"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { createKohaSource } = require("../src/modules/book-sync/clients/koha.client");
const { mergeMarcDetail } = require("../src/modules/book-sync/sources/koha.sync");

function marcResponse(fields) {
  return new Response(JSON.stringify({ fields }), { status: 200 });
}

test("Koha MARC strips ISBD punctuation from title and subtitle", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => marcResponse([
    { "245": { ind1: "1", ind2: "0", subfields: [{ a: "Core concepts in mathematics :" }, { b: "statistics /" }, { c: "Jose Cruz." }] } },
  ]);

  try {
    const detail = await createKohaSource({ baseUrl: "https://library.example.test", userAgent: "test-agent" })
      .getBiblioMarc("31383");
    assert.equal(detail.title, "Core concepts in mathematics");
    assert.equal(detail.subtitle, "statistics");
  } finally {
    global.fetch = originalFetch;
  }
});

test("Koha MARC keeps corporate authors from 110 and 710", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => marcResponse([
    { "110": { ind1: "2", ind2: " ", subfields: [{ a: "3G E-Learning LLC," }] } },
    { "710": { ind1: "2", ind2: " ", subfields: [{ a: "CSPC Library." }] } },
    { "700": { ind1: "1", ind2: " ", subfields: [{ a: "Cruz, Jose," }] } },
  ]);

  try {
    const detail = await createKohaSource({ baseUrl: "https://library.example.test", userAgent: "test-agent" })
      .getBiblioMarc("28074");
    assert.deepEqual(detail.authors.map((a) => a.name), ["3G E-Learning LLC", "CSPC Library", "Cruz, Jose"]);
  } finally {
    global.fetch = originalFetch;
  }
});

test("Koha item batch prefers the abstract over notes and drops blank text", async () => {
  const originalFetch = global.fetch;
  const items = [
    { item_id: 1, biblio_id: 1, biblio: { title: "With abstract :", abstract: "A thorough abstract.", notes: " " } },
    { item_id: 2, biblio_id: 2, biblio: { title: "Notes only /", notes: " Circulation note. " } },
    { item_id: 3, biblio_id: 3, biblio: { title: "Blank /", abstract: "   ", notes: " " } },
  ];
  global.fetch = async () => new Response(JSON.stringify(items), {
    status: 200,
    headers: { "X-Total-Count": String(items.length) },
  });

  try {
    const { books } = await createKohaSource({ baseUrl: "https://library.example.test", userAgent: "test-agent" })
      .fetchCatalogBatch();
    assert.deepEqual(
      books.map(({ title, description }) => [title, description]),
      [
        ["With abstract", "A thorough abstract."],
        ["Notes only", "Circulation note."],
        ["Blank", null],
      ],
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test("MARC detail replaces a whitespace description and malformed title", () => {
  const raw = {
    title: "Statistics :",
    subtitle: null,
    description: " ",
    authors: [{ name: "Cruz, Jose" }],
    rawData: { biblioId: 1, itemId: 9 },
  };
  mergeMarcDetail(raw, {
    title: "Statistics",
    subtitle: "a toolbox",
    description: "Real MARC summary.",
    authors: [{ name: "3G E-Learning" }],
    rawData: { biblioId: 1, subjects: ["Statistics"], tableOfContents: ["Chapter 1"] },
  });

  assert.equal(raw.title, "Statistics");
  assert.equal(raw.subtitle, "a toolbox");
  assert.equal(raw.description, "Real MARC summary.");
  assert.deepEqual(raw.authors.map((a) => a.name), ["Cruz, Jose", "3G E-Learning"]);
  assert.deepEqual(raw.rawData, {
    biblioId: 1,
    itemId: 9,
    subjects: ["Statistics"],
    tableOfContents: ["Chapter 1"],
  });
});

test("MARC detail keeps a long existing description and MARC 520 wins over a stub", () => {
  const long = "x".repeat(200);
  const raw = { title: "T", description: long, rawData: { biblioId: 1 } };
  mergeMarcDetail(raw, { description: "short MARC text" });
  assert.equal(raw.description, long);

  const stub = { title: "T", description: "stub", rawData: { biblioId: 1 } };
  mergeMarcDetail(stub, { description: "A much longer MARC 520 summary." });
  assert.equal(stub.description, "A much longer MARC 520 summary.");
});
