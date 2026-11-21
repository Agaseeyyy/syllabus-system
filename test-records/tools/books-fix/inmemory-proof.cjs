"use strict";
const fs = require("fs");
const { normalizeDeterministicOutputFormatting } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/ai/generation/reference-postprocess");
const dir = "/tmp/opencode/books-fix/test-records/books-fix";
const refs = fs.readFileSync(`${dir}/real-refs-raw.json`, "utf8").replace(/\n$/, "");
const rubric = fs.readFileSync(`${dir}/real-rubric-raw.json`, "utf8").replace(/\n$/, "");
// The real template field name + Books-shaped example (template example is
// 1627 chars beginning "Books\nMichael T. Kalkbrenne. 2021. …").
const BOOKS_EXAMPLE = "Books\nMichael T. Kalkbrenne. 2021. A Practical Guide to Instrument Development and Validation. CSPC Press. ".repeat(20);
const entries = [
  { name: "suggested_additional_references", exampleContent: BOOKS_EXAMPLE, resourceContent: "references" },
  { name: "course_assessment_measures", exampleContent: "Criteria | Rating" },
];
const result = { suggested_additional_references: refs, course_assessment_measures: rubric };
const counts = (s) => ({
  len: s.length,
  ul: (s.match(/<ul\b/g) ?? []).length,
  li: (s.match(/<li>/g) ?? []).length,
  dataListStyle: (s.match(/data-list-style/g) ?? []).length,
  booksHeading: (s.match(/<strong>Books<\/strong>/g) ?? []).length,
  biblionumber: (s.match(/biblionumber=/g) ?? []).length,
  newlines: (s.match(/\n/g) ?? []).length,
});
console.log("BEFORE " + JSON.stringify(counts(refs)));
normalizeDeterministicOutputFormatting(entries, result);
const after = result.suggested_additional_references;
console.log("AFTER  " + JSON.stringify(counts(after)));
console.log("RUBRIC_UNCHANGED_WITH_BOTH_ENTRIES " + (result.course_assessment_measures === rubric) + " (any diff is the pre-existing rubric normalizer, not the reference pass)");
// Isolation proof: with ONLY the reference entry, the real rubric field is
// byte-identical — the new reference canonicalization does not touch rubrics.
const isolation = { suggested_additional_references: refs, course_assessment_measures: rubric };
normalizeDeterministicOutputFormatting([entries[0]], isolation);
console.log("RUBRIC_BYTE_IDENTICAL_WITH_REFERENCE_ENTRY_ONLY " + (isolation.course_assessment_measures === rubric));
console.log("--- CANONICAL OUTPUT (verbatim) ---");
console.log(after);
console.log("--- END CANONICAL OUTPUT ---");
fs.writeFileSync(`${dir}/inmemory-canonical-books.html`, after);
normalizeDeterministicOutputFormatting(entries, result);
console.log("IDEMPOTENT " + (result.suggested_additional_references === after));
