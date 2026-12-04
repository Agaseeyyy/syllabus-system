const test = require("node:test");
const assert = require("node:assert/strict");

const {
  freezeCourseMetadata,
} = require("../src/modules/syllabus/services/course-metadata-freeze");

function buildTx(syllabus, programCourse = null) {
  const updates = [];
  return {
    updates,
    programCourse: {
      findFirst: async () => programCourse,
    },
    syllabus: {
      findUnique: async () => syllabus,
      update: async ({ where, data }) => {
        updates.push({ where, data });
        return { ...syllabus, ...data };
      },
    },
  };
}

test("freezeCourseMetadata fills empty bound fields from course and syllabus", async () => {
  const tx = buildTx({
    id: "syl-1",
    academicYear: "2026-2027",
    semester: "1st Semester",
    yearLevel: 2,
    contents: {
      courseTitle: "",
      courseCode: null,
      creditUnits: undefined,
    },
    courses: {
      title: "Data Structures",
      courseCode: "IT 201",
      units: 3,
    },
    program: { name: "BS Information Technology" },
    template: {
      structure: {
        variables: [
          { name: "courseTitle", binding: "course_title" },
          { name: "courseCode", binding: "course_code" },
          { name: "creditUnits", binding: "credit_units" },
          { name: "semester", binding: "semester" },
          { name: "academicYear", binding: "academic_year" },
          { name: "yearLevel", binding: "year_level" },
          { name: "degreeProgram", binding: "degree_program" },
        ],
      },
    },
  });

  const result = await freezeCourseMetadata(tx, "syl-1");

  assert.equal(tx.updates.length, 1);
  assert.deepEqual(tx.updates[0], {
    where: { id: "syl-1" },
    data: {
      contents: {
        courseTitle: "Data Structures",
        courseCode: "IT 201",
        creditUnits: "3",
        semester: "1st Semester",
        academicYear: "2026-2027",
        yearLevel: "2",
        degreeProgram: "BS Information Technology",
      },
    },
  });
  assert.equal(result.contents.courseTitle, "Data Structures");
});

test("freezeCourseMetadata leaves non-empty fields untouched", async () => {
  const tx = buildTx({
    id: "syl-2",
    academicYear: "2026-2027",
    semester: "1st Semester",
    yearLevel: 1,
    contents: {
      courseTitle: "Custom Syllabus Title",
      courseCode: "CUSTOM 101",
    },
    courses: {
      title: "Introduction to Computing",
      courseCode: "IT 101",
      units: 3,
    },
    program: { name: "BSIT" },
    template: {
      structure: {
        variables: [
          { name: "courseTitle", binding: "course_title" },
          { name: "courseCode", binding: "course_code" },
          { name: "creditUnits", binding: "credit_units" },
        ],
      },
    },
  });

  await freezeCourseMetadata(tx, "syl-2");

  assert.equal(tx.updates.length, 1);
  assert.deepEqual(tx.updates[0].data.contents, {
    courseTitle: "Custom Syllabus Title",
    courseCode: "CUSTOM 101",
    creditUnits: "3",
  });
});

test("freezeCourseMetadata ignores variables whose binding is not a course metadata binding", async () => {
  const tx = buildTx({
    id: "syl-3",
    academicYear: "2026-2027",
    semester: "1st Semester",
    yearLevel: 1,
    contents: {},
    courses: {
      title: "Introduction to Computing",
      courseCode: "IT 101",
      units: 3,
    },
    program: { name: "BSIT" },
    template: {
      structure: {
        variables: [
          { name: "instructorName", binding: "prepared_by_name" },
          { name: "deanName", binding: "approved_by_name" },
          { name: "courseCode", binding: "course_code" },
        ],
      },
    },
  });

  await freezeCourseMetadata(tx, "syl-3");

  assert.equal(tx.updates.length, 1);
  assert.deepEqual(tx.updates[0].data.contents, {
    courseCode: "IT 101",
  });
});

test("freezeCourseMetadata returns without an update when nothing changes", async () => {
  const syllabus = {
    id: "syl-4",
    academicYear: "2026-2027",
    semester: "1st Semester",
    yearLevel: 1,
    contents: {
      courseTitle: "Introduction to Computing",
      courseCode: "IT 101",
    },
    courses: {
      title: "Introduction to Computing",
      courseCode: "IT 101",
      units: 3,
    },
    program: { name: "BSIT" },
    template: {
      structure: {
        variables: [
          { name: "courseTitle", binding: "course_title" },
          { name: "courseCode", binding: "course_code" },
        ],
      },
    },
  };
  const tx = buildTx(syllabus);

  const result = await freezeCourseMetadata(tx, "syl-4");

  assert.equal(tx.updates.length, 0);
  assert.equal(result, syllabus);
});

test("freezeCourseMetadata returns null when syllabus is null", async () => {
  const tx = buildTx(null);

  const result = await freezeCourseMetadata(tx, "missing-syl");

  assert.equal(result, null);
  assert.equal(tx.updates.length, 0);
});

test("freezeCourseMetadata handles null contents", async () => {
  const tx = buildTx({
    id: "syl-null-contents",
    academicYear: "2026-2027",
    semester: "1st Semester",
    yearLevel: 1,
    contents: null,
    courses: {
      title: "Introduction to Computing",
      courseCode: "IT 101",
      units: 3,
    },
    program: { name: "BSIT" },
    template: {
      structure: {
        variables: [
          { name: "courseTitle", binding: "course_title" },
          { name: "courseCode", binding: "course_code" },
        ],
      },
    },
  });

  await freezeCourseMetadata(tx, "syl-null-contents");

  assert.equal(tx.updates.length, 1);
  assert.deepEqual(tx.updates[0].data.contents, {
    courseTitle: "Introduction to Computing",
    courseCode: "IT 101",
  });
});

test("freezeCourseMetadata handles missing relations safely", async () => {
  const tx = buildTx({
    id: "syl-missing-relations",
    academicYear: "2026-2027",
    semester: "1st Semester",
    yearLevel: 1,
    contents: {},
    courses: null,
    program: null,
    template: null,
  });

  const result = await freezeCourseMetadata(tx, "syl-missing-relations");

  assert.equal(tx.updates.length, 0);
  assert.equal(result.id, "syl-missing-relations");
});

test("freezeCourseMetadata treats empty rich-text HTML as empty and freezes metadata", async () => {
  const tx = buildTx({
    id: "syl-empty-html",
    academicYear: "2026-2027",
    semester: "1st Semester",
    yearLevel: 2,
    contents: {
      courseTitle: "<p></p>",
      courseCode: "<p><br></p>",
      creditUnits: "<p>&nbsp;</p>",
      semester: "<p>&#160;</p>",
      academicYear: "<p>2025-2026</p>",
    },
    courses: {
      title: "Data Structures",
      courseCode: "IT 201",
      units: 3,
    },
    program: { name: "BSIT" },
    template: {
      structure: {
        variables: [
          { name: "courseTitle", binding: "course_title" },
          { name: "courseCode", binding: "course_code" },
          { name: "creditUnits", binding: "credit_units" },
          { name: "semester", binding: "semester" },
          { name: "academicYear", binding: "academic_year" },
        ],
      },
    },
  });

  await freezeCourseMetadata(tx, "syl-empty-html");

  assert.equal(tx.updates.length, 1);
  assert.deepEqual(tx.updates[0].data.contents, {
    courseTitle: "Data Structures",
    courseCode: "IT 201",
    creditUnits: "3",
    semester: "1st Semester",
    academicYear: "<p>2025-2026</p>",
  });
});

test("freezeCourseMetadata fills the course description from the program course", async () => {
  const tx = buildTx(
    {
      id: "syl-desc",
      academicYear: "2026-2027",
      semester: "1st Semester",
      yearLevel: 2,
      programId: "prog-1",
      courseId: "course-1",
      contents: { courseDescription: "" },
      courses: {
        title: "Data Structures",
        courseCode: "IT 201",
        units: 3,
      },
      program: { name: "BSIT" },
      template: {
        structure: {
          variables: [
            { name: "courseDescription", binding: "course_description" },
          ],
        },
      },
    },
    { courseDescription: "Study of algorithms and data structures." },
  );

  await freezeCourseMetadata(tx, "syl-desc");

  assert.equal(tx.updates.length, 1);
  assert.deepEqual(tx.updates[0].data.contents, {
    courseDescription: "Study of algorithms and data structures.",
  });
});
