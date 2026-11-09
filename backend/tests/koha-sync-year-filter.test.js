"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { isKohaYearInRange, isPrefilterYearSkip } = require("../src/modules/book-sync/sources/koha.sync");

test("the Koha ingestion year cutoff includes unknown years and excludes pre-2020 records", () => {
  assert.equal(isKohaYearInRange(null), true);
  assert.equal(isKohaYearInRange(undefined), true);
  assert.equal(isKohaYearInRange(2018), false);
  assert.equal(isKohaYearInRange(2019), false);
  assert.equal(isKohaYearInRange(2020), true);
});

test("prefilter skip drops pre-2020 items with no in-scope stored row", () => {
  const book = { publishYear: 2018, rawData: { biblioId: "4030" } };
  assert.equal(isPrefilterYearSkip(book, new Set()), true);
  assert.equal(isPrefilterYearSkip(book, new Set(["99999"])), true);
});

test("prefilter skip keeps an in-scope stored row so its thin metadata can heal", () => {
  const book = { publishYear: 2018, rawData: { biblioId: "4030" } };
  assert.equal(isPrefilterYearSkip(book, new Set(["4030"])), false);
});

test("prefilter skip never drops in-range or undated items", () => {
  const inScope = new Set();
  assert.equal(isPrefilterYearSkip({ publishYear: 2022, rawData: { biblioId: "1" } }, inScope), false);
  assert.equal(isPrefilterYearSkip({ publishYear: null, rawData: { biblioId: "2" } }, inScope), false);
});

test("prefilter skip matches numeric and text biblio ids", () => {
  const book = { publishYear: 2015, rawData: { biblioId: 4030 } };
  assert.equal(isPrefilterYearSkip(book, new Set(["4030"])), false);
});
