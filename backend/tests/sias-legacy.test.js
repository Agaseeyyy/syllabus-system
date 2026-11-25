const test = require("node:test");
const assert = require("node:assert/strict");

const {
  isLegacySubjectLoad,
  readLegacySubjectLoad,
  readLegacySubjects,
  readSubjectLoadRow,
} = require("../src/modules/sias/normalize");

function payload() {
  return {
    list: [
      [
        "D0016",
        "1",
        "10",
        "",
        "300",
        "300",
        "300",
        "0",
        "300",
        "0",
        "300",
        "2-5 pm T",
        "",
        "AB4-OPEN",
        "",
        "0",
        "0",
        "0",
        "40",
        "772",
      ],
      [
        "",
        "0",
        "0",
        "",
        "0",
        "200",
        "0",
        "0",
        "0",
        "0",
        "200",
        "4-6 pm Su",
        "",
        "AB4-TR004",
        "",
        "",
        "",
        "",
        "",
        "0",
      ],
      [
        "D9999",
        "1",
        "999",
        "",
        "300",
        "300",
        "0",
        "0",
        "300",
        "0",
        "300",
        "8-9 am M",
        "",
        "AB4-X",
        "",
        "0",
        "0",
        "0",
        "10",
        "999",
      ],
    ],
    sectionDict: { "1": "BSIT 4B" },
    subjectDict: { "10": { Code: "IT 4113                       ", Name: "Capstone" } },
    instDict: { "772": { Code: "PRIANES", Name: "Prianes, Freddie B." } },
  };
}

test("recognizes the legacy subject-load shape", () => {
  assert.equal(isLegacySubjectLoad(payload()), true);
  assert.equal(isLegacySubjectLoad([]), false);
  assert.equal(isLegacySubjectLoad({ list: [] }), false);
});

test("expands assigned rows and skips unassigned placeholders", () => {
  const rows = readLegacySubjectLoad(payload());
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {
    instructor: "PRIANES",
    instructorName: "Prianes, Freddie B.",
    subject: "IT 4113",
    subjectTitle: "Capstone",
    section: "BSIT 4B",
    class: "D0016",
    schedule: "2-5 pm T",
    room: "AB4-OPEN",
    units: 3,
    size: 40,
    component: null,
  });
  assert.equal(rows[1].instructor, null);
  assert.equal(rows[1].subject, null);
});

test("derives used courses, deduplicated, with the lecture unit", () => {
  const data = payload();
  data.list.push([
    "D0017",
    "1",
    "10",
    "",
    "100",
    "100",
    "0",
    "100",
    "0",
    "100",
    "100",
    "1-3 pm F",
    "Lab",
    "AB4-OPEN",
    "",
    "0",
    "0",
    "0",
    "10",
    "772",
  ]);
  data.list.push([
    "D0018",
    "1",
    "11",
    "",
    "300",
    "300",
    "300",
    "0",
    "300",
    "0",
    "300",
    "7-10 am W",
    "",
    "AB4-NAS",
    "",
    "0",
    "0",
    "0",
    "10",
    "772",
  ]);
  data.subjectDict["11"] = {
    Code: "CCIT 106",
    Name: "Systems Integration",
  };
  assert.deepEqual(readLegacySubjects(data), [
    { code: "IT 4113", title: "Capstone", units: 3 },
    { code: "CCIT 106", title: "Systems Integration", units: 3 },
  ]);
});

test("keeps unresolved assigned rows so partial parses stay visible", () => {
  const rows = readLegacySubjectLoad(payload());
  assert.equal(readSubjectLoadRow(rows[0]).subjectCode, "IT 4113");
  assert.equal(readSubjectLoadRow(rows[0]).classCode, "D0016");
  assert.equal(readSubjectLoadRow(rows[0]).programCode, "BSIT");
  assert.equal(readSubjectLoadRow(rows[0]).yearLevel, 4);
  assert.equal(readSubjectLoadRow(rows[1]), null);
});
