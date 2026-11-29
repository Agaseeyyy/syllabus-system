const test = require("node:test");
const assert = require("node:assert/strict");

const {
  currentTerm,
  canonicalCode,
} = require("../src/modules/courses/elective-mapping.service");

test("the mapping term uses the same SIAS code the sync writes", () => {
  assert.deepEqual(
    currentTerm({ academicYear: "2026-2027", semester: "1st Semester" }),
    {
      periodCode: "26-1",
      academicYear: "2026-2027",
      semester: "1st Semester",
    },
  );
  assert.equal(
    currentTerm({ academicYear: "2025-2026", semester: "2nd Semester" })
      .periodCode,
    "25-2",
  );
  assert.equal(
    currentTerm({ academicYear: "2025-2026", semester: "Summer" }).periodCode,
    "25-3",
  );
});

test("a missing or malformed active term is rejected", () => {
  assert.equal(currentTerm({ academicYear: "", semester: "1st Semester" }), null);
  assert.equal(currentTerm({ academicYear: "2026", semester: "1st Semester" }), null);
  assert.equal(currentTerm({ academicYear: "2026-2027", semester: "" }), null);
});

test("slot codes compare without case or spacing", () => {
  assert.equal(canonicalCode(" elect 1b "), "ELECT 1B");
  assert.equal(canonicalCode("IS   ELECT  2"), "IS ELECT 2");
  assert.equal(canonicalCode(null), "");
});
