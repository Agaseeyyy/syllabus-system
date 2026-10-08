"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createKohaSource,
  parseKohaCallnumberYear,
} = require("../src/modules/book-sync/clients/koha.client");

test("parses only a trailing year from a Koha item call number", () => {
  assert.equal(parseKohaCallnumberYear("UTH BSIT A321a 2024"), 2024);
  assert.equal(parseKohaCallnumberYear("Ser ENGR 2 v.34 n.2 2012"), 2012);
  assert.equal(parseKohaCallnumberYear("CIR 621.381 2023 A12"), null);
  assert.equal(parseKohaCallnumberYear("Ser ENGR 2 v.34 n.2 2012/2014"), null);
  assert.equal(parseKohaCallnumberYear(null), null);
});

test("uses item callnumber year only when Koha publication and copyright years are absent", async () => {
  const originalFetch = global.fetch;
  const items = [
    {
      item_id: 1,
      biblio_id: 101,
      callnumber: "UTH BSIT A321a 2024",
      biblio: { title: "Thesis" },
    },
    {
      item_id: 2,
      biblio_id: 102,
      callnumber: "FIL 302.23 A12 2024",
      biblio: { title: "Book with publication year", publication_year: "2019" },
    },
    {
      item_id: 3,
      biblio_id: 103,
      callnumber: "Ser NUR 7 v.26 2013",
      biblio: { title: "Journal with copyright year", copyright_date: "2008" },
    },
  ];

  global.fetch = async () => new Response(JSON.stringify(items), {
    status: 200,
    headers: { "X-Total-Count": String(items.length) },
  });

  try {
    const { books } = await createKohaSource({
      baseUrl: "https://library.example.test",
      userAgent: "test-agent",
    }).fetchCatalogBatch();

    assert.deepEqual(
      books.map(({ publishYear, publishYearSource }) => [publishYear, publishYearSource]),
      [[2024, "item_callnumber"], [2019, "publication"], [2008, "copyright"]],
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test("reads publication years from Koha MARC continuing-resource and detailed-date fields", async () => {
  const originalFetch = global.fetch;
  const datesByBiblioId = new Map([
    ["201", "260223c2019 ph r p i 00 0 eng d"],
    ["202", "260223d19982023ph r p i 00 0 eng d"],
    ["203", "260223e20240115ph r p i 00 0 eng d"],
    ["204", "260223r20102005ph r p i 00 0 eng d"],
    ["205", "260223d19989999ph r p i 00 0 eng d"],
  ]);

  global.fetch = async (url) => {
    const biblioId = new URL(url).pathname.split("/").at(-1);
    return new Response(JSON.stringify({ fields: [{ "008": datesByBiblioId.get(biblioId) }] }), {
      status: 200,
    });
  };

  try {
    const source = createKohaSource({
      baseUrl: "https://library.example.test",
      userAgent: "test-agent",
    });
    const books = [];
    for (const biblioId of datesByBiblioId.keys()) {
      books.push(await source.getBiblioMarc(biblioId));
    }

    assert.deepEqual(
      books.map(({ publishYear, publishYearSource }) => [publishYear, publishYearSource]),
      [
        [2019, "publication"],
        [2023, "publication"],
        [2024, "publication"],
        [2010, "publication"],
        [1998, "publication"],
      ],
    );
  } finally {
    global.fetch = originalFetch;
  }
});
