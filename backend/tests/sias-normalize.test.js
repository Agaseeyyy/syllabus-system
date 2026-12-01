const test = require("node:test");
const assert = require("node:assert/strict");

const {
  unwrapRows,
  readFacultyRow,
  readSubjectLoadRow,
  parseSection,
  normalizeCode,
  normalizeName,
  nameKey,
  firstLastKey,
} = require("../src/modules/sias/normalize");
const { parsePeriod } = require("../src/modules/sias/period");

test("periods map to the app's academic year and semester", () => {
  assert.deepEqual(parsePeriod("25-1"), {
    periodCode: "25-1",
    academicYear: "2025-2026",
    semester: "1st Semester",
  });
  assert.deepEqual(parsePeriod("25-2"), {
    periodCode: "25-2",
    academicYear: "2025-2026",
    semester: "2nd Semester",
  });
  assert.equal(parsePeriod("25-3").semester, "Summer");
  assert.deepEqual(parsePeriod("25-s"), {
    periodCode: "25-S",
    academicYear: "2025-2026",
    semester: "Summer",
  });
  assert.equal(parsePeriod("2025-1"), null);
  assert.equal(parsePeriod("25-9"), null);
  assert.equal(parsePeriod(""), null);
});

test("response wrappers are unwrapped without guessing row fields", () => {
  assert.deepEqual(unwrapRows([{ id: 1 }]), [{ id: 1 }]);
  assert.deepEqual(unwrapRows({ data: [{ id: 1 }] }), [{ id: 1 }]);
  assert.deepEqual(unwrapRows({ data: { rows: [{ id: 1 }] } }), [{ id: 1 }]);
  assert.deepEqual(unwrapRows({ AZZLER: { name: "Azzler" } }), [
    { code: "AZZLER", name: "Azzler" },
  ]);
  assert.deepEqual(unwrapRows(null), []);
});

test("faculty rows accept the common code and name spellings", () => {
  assert.deepEqual(
    readFacultyRow({ username: "AZZLER", fullName: "Azzler, Ana", email: "a@x" }),
    {
      code: "AZZLER",
      normalizedCode: "AZZLER",
      name: "Azzler, Ana",
      email: "a@x",
      departmentCode: null,
      departmentName: null,
    },
  );
  assert.deepEqual(readFacultyRow({ code: "BENITEZ", name: "Ian Benitez" }), {
    code: "BENITEZ",
    normalizedCode: "BENITEZ",
    name: "Ian Benitez",
    email: null,
    departmentCode: null,
    departmentName: null,
  });
  assert.equal(readFacultyRow({ name: "No code" }), null);
});

test("section strings carry the program and year", () => {
  assert.deepEqual(parseSection("BSIT 3B"), { programCode: "BSIT", yearLevel: 3 });
  assert.deepEqual(parseSection("BSIT-4A"), { programCode: "BSIT", yearLevel: 4 });
  assert.deepEqual(parseSection(""), {});
  assert.deepEqual(parseSection("3B"), {});
});

test("subject-load rows normalize instructor, subject, section, and program", () => {
  const row = readSubjectLoadRow({
    instructor: "AZZLER",
    subject: "IT 101",
    section: "BSIT 3B",
    class: "D0406",
    schedule: { day: "Wednesday", start: "1:00 PM", end: "3:00 PM" },
  });
  assert.equal(row.instructorCode, "AZZLER");
  assert.equal(row.subjectCode, "IT 101");
  assert.equal(row.normalizedSubjectCode, "IT101");
  assert.equal(row.section, "BSIT 3B");
  assert.equal(row.classCode, "D0406");
  assert.equal(row.sectionKey, "D0406");
  assert.equal(row.programCode, "BSIT");
  assert.equal(row.yearLevel, 3);
  assert.deepEqual(row.schedule, {
    day: "Wednesday",
    start: "1:00 PM",
    end: "3:00 PM",
  });
});

test("explicit program and year beat the section prefix", () => {
  const row = readSubjectLoadRow({
    instructor: "BENITEZ",
    subject: { code: "CS 101", title: "Discrete Mathematics" },
    section: "BSIT 3B",
    program: "BSCS",
    year: 2,
  });
  assert.equal(row.subjectCode, "CS 101");
  assert.equal(row.subjectTitle, "Discrete Mathematics");
  assert.equal(row.programCode, "BSCS");
  assert.equal(row.yearLevel, 2);
});

test("rows without an instructor or subject are rejected", () => {
  assert.equal(readSubjectLoadRow({ subject: "IT 101" }), null);
  assert.equal(readSubjectLoadRow({ instructor: "AZZLER" }), null);
});

test("codes compare without punctuation and names compare without case", () => {
  assert.equal(normalizeCode("it-101"), "IT101");
  assert.equal(normalizeCode("BSIT 3B"), "BSIT3B");
  assert.equal(normalizeName("  Azzler,  Ana "), "azzler ana");
});

test("name keys ignore order, middle initials, and suffixes", () => {
  assert.equal(nameKey("Paguio, Noel V."), "noel paguio");
  assert.equal(nameKey("Noel Paguio"), "noel paguio");
  assert.equal(nameKey("Benitez, Ian M. Jr."), "benitez ian");
  assert.notEqual(nameKey("Maria Cruz Santos"), nameKey("Maria Santos"));
});

test("first+last keys ignore middle names for Google accounts", () => {
  assert.equal(firstLastKey("Noel Victor Paguio"), "noel paguio");
  assert.equal(firstLastKey("Paguio, Noel V."), "noel paguio");
  assert.equal(firstLastKey("Juan Dela Cruz"), "juan cruz");
  assert.equal(firstLastKey("Dela Cruz, Juan P."), "juan cruz");
  assert.equal(firstLastKey("Benitez, Ian M. Jr."), "ian benitez");
  assert.equal(firstLastKey("Maria Cruz Santos"), "maria santos");
});

test("a subject-load row can carry an instructor name without a code", () => {
  const row = readSubjectLoadRow({
    instructorName: "Ana Azzler",
    subject: "IT 101",
    section: "BSIT 1A",
  });
  assert.equal(row.instructorCode, null);
  assert.equal(row.instructorName, "Ana Azzler");
  assert.equal(row.subjectCode, "IT 101");
});

test("an instructor object supplies its name when no code is present", () => {
  const row = readSubjectLoadRow({
    instructor: { name: "Ana Azzler" },
    subject: "IT 101",
    section: "BSIT 1A",
  });
  assert.equal(row.instructorName, "Ana Azzler");
});
