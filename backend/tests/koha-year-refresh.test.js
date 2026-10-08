"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { prisma } = require("../src/shared/lib/db");

const {
  getBiblioIds,
  getYearRefreshUpdate,
  refreshMissingKohaYears,
} = require("../src/modules/book-sync/sources/koha-year-refresh");

test("returns distinct stored and source URL Koha biblio ids in priority order", () => {
  assert.deepEqual(
    getBiblioIds({
      rawData: { biblioId: 123 },
      sourceUrls: [
        "https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=456",
        "https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=456",
        "https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=789&item=1",
      ],
    }),
    ["123", "456", "789"],
  );
  assert.deepEqual(
    getBiblioIds({ rawData: {}, sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=456"] }),
    ["456"],
  );
  assert.deepEqual(getBiblioIds({ rawData: {}, sourceUrls: ["https://example.com/book"] }), []);
});

test("refresh tries saved Koha URL ids when the stored biblio id has no year", async () => {
  const originalFindMany = prisma.book.findMany;
  const originalUpdateMany = prisma.book.updateMany;
  const attemptedIds = [];

  prisma.book.findMany = async () => [{
    id: "book-1",
    rawData: { biblioId: "123" },
    sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=456"],
  }];
  prisma.book.updateMany = async ({ where, data }) => {
    assert.equal(where.id, "book-1");
    assert.equal(data.publishYear, 2020);
    return { count: 1 };
  };

  try {
    const stats = await refreshMissingKohaYears({
      getBiblioMarc: async (id) => {
        attemptedIds.push(id);
        return id === "123" ? { publishYear: null } : { publishYear: 2020 };
      },
    });

    assert.deepEqual(attemptedIds, ["123", "456"]);
    assert.equal(stats.marcYearResolved, 1);
    assert.equal(stats.marcYearUnresolved, 0);
  } finally {
    prisma.book.findMany = originalFindMany;
    prisma.book.updateMany = originalUpdateMany;
  }
});

test("refresh resolves a stored Koha callnumber year without a MARC request", async () => {
  const originalFindMany = prisma.book.findMany;
  const originalUpdateMany = prisma.book.updateMany;
  let marcRequests = 0;

  prisma.book.findMany = async () => [{
    id: "book-2",
    rawData: { callnumber: "UTH BSIT A321a 2024" },
    sourceUrls: [],
  }];
  prisma.book.updateMany = async ({ data }) => {
    assert.equal(data.publishYear, 2024);
    assert.equal(data.rawData.kohaPublishYearSource, "item_callnumber");
    return { count: 1 };
  };

  try {
    const stats = await refreshMissingKohaYears({
      getBiblioMarc: async () => {
        marcRequests += 1;
        return null;
      },
    });

    assert.equal(marcRequests, 0);
    assert.equal(stats.marcYearResolved, 1);
    assert.equal(stats.marcYearUnresolved, 0);
  } finally {
    prisma.book.findMany = originalFindMany;
    prisma.book.updateMany = originalUpdateMany;
  }
});

test("builds a year-only update that preserves existing Koha metadata", () => {
  const update = getYearRefreshUpdate(
    { rawData: { biblioId: "123", edition: "2nd ed." } },
    { publishYear: 2021, publishYearSource: "publication" },
  );

  assert.equal(update.publishYear, 2021);
  assert.deepEqual(update.rawData, {
    biblioId: "123",
    edition: "2nd ed.",
    kohaPublishYearSource: "publication",
  });
  assert.ok(update.lastSyncedAt instanceof Date);
  assert.equal(getYearRefreshUpdate({ rawData: {} }, { publishYear: null }), null);
});
