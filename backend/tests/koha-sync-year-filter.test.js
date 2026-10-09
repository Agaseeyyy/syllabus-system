"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { isKohaYearInRange } = require("../src/modules/book-sync/sources/koha.sync");

test("the Koha ingestion year cutoff includes unknown years and excludes pre-2020 records", () => {
  assert.equal(isKohaYearInRange(null), true);
  assert.equal(isKohaYearInRange(undefined), true);
  assert.equal(isKohaYearInRange(2018), false);
  assert.equal(isKohaYearInRange(2019), false);
  assert.equal(isKohaYearInRange(2020), true);
});
