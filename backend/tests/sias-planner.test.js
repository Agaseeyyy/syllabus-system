const test = require("node:test");
const assert = require("node:assert/strict");

const { buildAssignmentPlan, resolveProgramInstructorCodes } = require("../src/modules/sias/planner");
const { readFacultyRow, readSubjectLoadRow, parsePeriod } = require("../src/modules/sias/normalize");

const term = parsePeriod("25-1");

const users = [
  { id: "u-azzler", name: "Ana Azzler", email: "azzler@x", siasInstructorCode: "AZZLER" },
  { id: "u-benitez", name: "Ian Benitez", email: "benitez@x", siasInstructorCode: null },
  { id: "u-dup-1", name: "Same Name", email: "one@x", siasInstructorCode: null },
  { id: "u-dup-2", name: "Same Name", email: "two@x", siasInstructorCode: null },
];

const courses = [
  { id: "c-it101", courseCode: "IT 101", siasCourseCode: null, title: "Introduction to Computing" },
  { id: "c-cs101", courseCode: "CS 101", siasCourseCode: "CS101-OLD", title: "Discrete Mathematics" },
];

const programs = [
  { id: "BSIT", name: "Bachelor of Science in Information Technology" },
  { id: "BSCS", name: "Bachelor of Science in Computer Science" },
];

const placements = [
  {
    id: "p-it101",
    courseId: "c-it101",
    curriculumId: "cur-bsit",
    yearLevel: [1],
    semester: "1st Semester",
    curriculum: { programId: "BSIT" },
  },
  {
    id: "p-cs101",
    courseId: "c-cs101",
    curriculumId: "cur-bscs",
    yearLevel: [2],
    semester: "1st Semester",
    curriculum: { programId: "BSCS" },
  },
];

function facultyRows(rows) {
  return rows.map(readFacultyRow).filter(Boolean);
}

test("a term row resolves instructor, course, program, year, and curriculum", () => {
  const plan = buildAssignmentPlan({
    term,
    facultyRows: facultyRows([{ code: "AZZLER", name: "Ana Azzler" }]),
    subjectRows: [
      readSubjectLoadRow({
        instructor: "AZZLER",
        subject: "IT 101",
        section: "BSIT 1A",
        class: "D0001",
        schedule: { day: "Monday" },
      }),
    ],
    users,
    courses,
    programs,
    placements,
  });

  assert.equal(plan.assignments.length, 1);
  assert.deepEqual(plan.assignments[0], {
    courseId: "c-it101",
    instructorId: "u-azzler",
    curriculumId: "cur-bsit",
    programId: "BSIT",
    yearLevel: 1,
    academicYear: "2025-2026",
    semester: "1st Semester",
    periodCode: "25-1",
    source: "SIAS",
    section: "BSIT 1A",
    classCode: "D0001",
    sectionKey: "D0001",
    schedule: { day: "Monday" },
    matchedBy: { instructor: "code", course: "courseCode" },
  });
});

test("a course alias resolves when the app code differs from SIAS", () => {
  const plan = buildAssignmentPlan({
    term,
    facultyRows: [],
    subjectRows: [
      readSubjectLoadRow({
        instructor: "AZZLER",
        subject: "CS101-OLD",
        section: "BSCS 2A",
        class: "D0002",
      }),
    ],
    users,
    courses,
    programs,
    placements,
  });

  assert.equal(plan.assignments.length, 1);
  assert.equal(plan.assignments[0].courseId, "c-cs101");
  assert.equal(plan.assignments[0].matchedBy.course, "siasCourseCode");
  assert.equal(plan.assignments[0].curriculumId, "cur-bscs");
});

test("an unambiguous name match is accepted but two same names are not", () => {
  const one = buildAssignmentPlan({
    term,
    facultyRows: facultyRows([{ code: "BENITEZ", name: "Ian Benitez" }]),
    subjectRows: [
      readSubjectLoadRow({ instructor: "BENITEZ", subject: "IT 101", section: "BSIT 1A" }),
    ],
    users,
    courses,
    programs,
    placements,
  });
  assert.equal(one.assignments.length, 1);
  assert.equal(one.assignments[0].instructorId, "u-benitez");
  assert.equal(one.assignments[0].matchedBy.instructor, "name");

  const two = buildAssignmentPlan({
    term,
    facultyRows: facultyRows([{ code: "SAME", name: "Same Name" }]),
    subjectRows: [
      readSubjectLoadRow({ instructor: "SAME", subject: "IT 101", section: "BSIT 1A" }),
    ],
    users,
    courses,
    programs,
    placements,
  });
  assert.equal(two.assignments.length, 0);
  assert.equal(two.unmatchedInstructors[0].reason, "ambiguous_name");
});

test("a comma-formatted SIAS name still matches the app user", () => {
  const plan = buildAssignmentPlan({
    term,
    facultyRows: facultyRows([
      { code: "BENITEZ", name: "Benitez, Ian M." },
    ]),
    subjectRows: [
      readSubjectLoadRow({
        instructor: "BENITEZ",
        subject: "IT 101",
        section: "BSIT 1A",
      }),
    ],
    users,
    courses,
    programs,
    placements,
  });

  assert.equal(plan.assignments.length, 1);
  assert.equal(plan.assignments[0].instructorId, "u-benitez");
  assert.equal(plan.assignments[0].matchedBy.instructor, "name");
});

test("program codes come from saved codes or unique faculty names", () => {
  const resolved = resolveProgramInstructorCodes({
    programUsers: [
      { name: "Ian Benitez", siasInstructorCode: null },
      { name: "Ana Azzler", siasInstructorCode: "AZZLER" },
      { name: "Nobody Here", siasInstructorCode: null },
    ],
    facultyRows: facultyRows([
      { code: "BENITEZ", name: "Benitez, Ian M." },
      { code: "AZZLER", name: "Azzler, Ana" },
    ]),
  });

  assert.deepEqual(resolved.codes.sort(), ["AZZLER", "BENITEZ"]);
  assert.deepEqual(resolved.unmapped, [
    { name: "Nobody Here", reason: "not_found" },
  ]);
});

test("an ambiguous faculty name is not auto-resolved", () => {
  const resolved = resolveProgramInstructorCodes({
    programUsers: [{ name: "Maria Santos", siasInstructorCode: null }],
    facultyRows: facultyRows([
      { code: "SANTOS1", name: "Santos, Maria" },
      { code: "SANTOS2", name: "Santos, Maria" },
    ]),
  });

  assert.deepEqual(resolved.codes, []);
  assert.deepEqual(resolved.unmapped, [
    { name: "Maria Santos", reason: "ambiguous_name" },
  ]);
});

test("unmatched subjects and ambiguous curricula are reported, not guessed", () => {
  const plan = buildAssignmentPlan({
    term,
    facultyRows: [],
    subjectRows: [
      readSubjectLoadRow({ instructor: "AZZLER", subject: "UNKNOWN 1", section: "BSIT 1A" }),
      readSubjectLoadRow({ instructor: "AZZLER", subject: "IT 101", section: "BSIT 1A" }),
    ],
    users,
    courses,
    programs,
    placements: [
      ...placements,
      {
        id: "p-it101-second",
        courseId: "c-it101",
        curriculumId: "cur-bsit-second",
        yearLevel: [1],
        semester: "1st Semester",
        curriculum: { programId: "BSIT" },
      },
    ],
  });

  assert.equal(plan.assignments.length, 1);
  assert.equal(plan.assignments[0].curriculumId, null);
  assert.equal(plan.unmatchedSubjects[0].code, "UNKNOWN 1");
  assert.equal(plan.ambiguousCurricula.length, 1);
  assert.deepEqual(plan.ambiguousCurricula[0].candidates.sort(), [
    "cur-bsit",
    "cur-bsit-second",
  ]);
});

test("two sections of one course stay separate; repeated schedules merge", () => {
  const plan = buildAssignmentPlan({
    term,
    facultyRows: [],
    subjectRows: [
      readSubjectLoadRow({
        instructor: "AZZLER",
        subject: "IT 101",
        section: "BSIT 1A",
        class: "D0001",
        schedule: { day: "Monday" },
      }),
      readSubjectLoadRow({
        instructor: "AZZLER",
        subject: "IT 101",
        section: "BSIT 1A",
        class: "D0001",
        schedule: { day: "Wednesday" },
      }),
      readSubjectLoadRow({
        instructor: "AZZLER",
        subject: "IT 101",
        section: "BSIT 1B",
        class: "D0002",
        schedule: { day: "Tuesday" },
      }),
    ],
    users,
    courses,
    programs,
    placements,
  });

  assert.equal(plan.assignments.length, 2);
  const first = plan.assignments.find((row) => row.classCode === "D0001");
  assert.deepEqual(first.schedule, [{ day: "Monday" }, { day: "Wednesday" }]);
  assert.equal(plan.duplicateRows.length, 1);
});

test("a legacy short semester still matches the term's long form", () => {
  const plan = buildAssignmentPlan({
    term,
    facultyRows: [],
    subjectRows: [
      readSubjectLoadRow({
        instructor: "AZZLER",
        subject: "LEG 101",
        section: "BSIT 1A",
        class: "D-LEG",
      }),
    ],
    users,
    courses: [
      ...courses,
      { id: "c-legacy", courseCode: "LEG 101", siasCourseCode: null, title: "Legacy" },
    ],
    programs,
    placements: [
      ...placements,
      {
        id: "p-legacy",
        courseId: "c-legacy",
        curriculumId: "cur-legacy",
        yearLevel: [1],
        semester: "1st",
        curriculum: { programId: "BSIT" },
      },
    ],
  });

  assert.equal(plan.assignments.length, 1);
  assert.equal(plan.assignments[0].curriculumId, "cur-legacy");
});

test("a name-only subject-load row matches one app user by name", () => {
  const plan = buildAssignmentPlan({
    term,
    facultyRows: [],
    subjectRows: [
      readSubjectLoadRow({
        instructorName: "Ana Azzler",
        subject: "IT 101",
        section: "BSIT 1A",
        class: "D-NAME",
      }),
    ],
    users,
    courses,
    programs,
    placements,
  });

  assert.equal(plan.assignments.length, 1);
  assert.equal(plan.assignments[0].instructorId, "u-azzler");
  assert.equal(plan.assignments[0].matchedBy.instructor, "name");
});
