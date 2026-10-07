"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  getBiblioId,
  getYearRefreshUpdate,
} = require("../src/modules/book-sync/sources/koha-year-refresh");

test("uses the stored Koha biblio id and falls back to the Koha source URL", () => {
  assert.equal(getBiblioId({ rawData: { biblioId: 123 }, sourceUrls: [] }), "123");
  assert.equal(
    getBiblioId({ rawData: {}, sourceUrls: ["https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=456"] }),
    "456",
  );
  assert.equal(getBiblioId({ rawData: {}, sourceUrls: ["https://example.com/book"] }), null);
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
