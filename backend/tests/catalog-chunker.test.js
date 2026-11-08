"use strict";

// Structured chunking of stored Koha descriptions (summary + TOC + subjects).

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const {
  parseCatalogDescription,
  groupTocEntries,
  chunkCatalogDescription,
} = require(path.resolve(__dirname, "..", "src", "modules", "book-lookup", "utils", "catalog-chunker"));

test("parseCatalogDescription separates summary, TOC and subjects", () => {
  const parsed = parseCatalogDescription(
    "A real summary paragraph.\n\nTable of Contents:\nAlpha -- Beta -- Gamma\n\nSubjects: Physics",
  );
  assert.equal(parsed.prose, "A real summary paragraph.");
  assert.deepEqual(parsed.tocEntries, ["Alpha", "Beta", "Gamma"]);
  assert.deepEqual(parsed.subjects, ["Physics"]);
});

test("parseCatalogDescription drops MARC boilerplate notes", () => {
  const parsed = parseCatalogDescription(
    "Includes index.\n\nRevision of: Essentials of pharmacology. [2019], 8th ed.\n\nReal sentence about the book.",
  );
  assert.equal(parsed.prose, "Real sentence about the book.");
});

test("parseCatalogDescription returns empty parts for blank input", () => {
  assert.deepEqual(parseCatalogDescription(null), { prose: "", tocEntries: [], subjects: [], notes: [] });
  assert.deepEqual(parseCatalogDescription("   "), { prose: "", tocEntries: [], subjects: [], notes: [] });
});

test("groupTocEntries merges short entries and never exceeds the max", () => {
  const groups = groupTocEntries(["A", "B", "C", "D", "E"]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0], "A -- B -- C -- D -- E");

  const long = Array.from({ length: 40 }, (_, i) => `Chapter ${i} covering a reasonably detailed subject`);
  const longGroups = groupTocEntries(long);
  assert.ok(longGroups.length > 1);
  for (const group of longGroups) assert.ok(group.length <= 700, `group too long: ${group.length}`);
  assert.equal(longGroups.join(" -- ").split(" -- ").length, 40, "no entry lost");
});

test("chunkCatalogDescription splits a TOC-only description into TOC chunks", () => {
  const units = chunkCatalogDescription(
    "Table of Contents:\nWhat is interaction design -- The process of interaction design -- Conceptualizing interaction -- Cognition and perception -- Social interaction",
  );
  assert.ok(units.length >= 1);
  assert.ok(units.every((u) => u.kind === "toc"));
  assert.match(units[0].text, /^Table of Contents: /);
  assert.match(units.map((u) => u.text).join(" "), /Cognition and perception/);
});

test("chunkCatalogDescription keeps a summary separate from subjects", () => {
  const units = chunkCatalogDescription(
    "This book explains the topic thoroughly.\n\nSubjects: Chemistry, Biology\n\nIncludes index.",
  );
  assert.deepEqual(units.map((u) => u.kind), ["summary", "subjects"]);
  assert.equal(units[1].text, "Subjects: Chemistry, Biology");
});

test("chunkCatalogDescription falls back to boilerplate rather than wiping a book's only evidence", () => {
  const units = chunkCatalogDescription("Revision of: Essentials of pharmacology. [2019], 8th ed.");
  assert.equal(units.length, 1);
  assert.match(units[0].text, /Revision of/);

  const indexOnly = chunkCatalogDescription("Includes index.");
  assert.equal(indexOnly.length, 1, "must never produce zero chunks for a non-empty description");
  assert.equal(indexOnly[0].text, "Includes index.");
});

test("chunkCatalogDescription returns no units for boilerplate-only text", () => {
  assert.deepEqual(chunkCatalogDescription(""), []);
  assert.deepEqual(chunkCatalogDescription(null), []);
});
