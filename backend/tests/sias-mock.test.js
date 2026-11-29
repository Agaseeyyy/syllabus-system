const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { createMockSiasApp } = require("../scripts/mock-sias");
const { SiasClient } = require("../src/modules/sias/client");

async function withMock(run) {
  const app = createMockSiasApp({
    fixtureDir: "/tmp/opencode/sias-fixtures-do-not-exist",
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const { port } = server.address();
    await run(`http://127.0.0.1:${port}`);
  } finally {
    server.close();
  }
}

test("the mock exposes a department-filterable faculty list", async () => {
  await withMock(async (baseUrl) => {
    const client = new SiasClient({
      baseUrl,
      username: "mock",
      password: "mock",
    });
    await client.login();
    const faculties = await client.getFaculties();
    const rows = Array.isArray(faculties) ? faculties : faculties.data;
    const ccs = rows.filter((row) => row.departmentCode === "CCS");
    assert.equal(ccs.length, 100);
    assert.ok(ccs.some((row) => row.facultyCode === "PRIANES"));
  });
});

test("the mock serves one raw load per instructor", async () => {
  await withMock(async (baseUrl) => {
    const client = new SiasClient({
      baseUrl,
      username: "mock",
      password: "mock",
    });
    await client.login();
    const payload = await client.getSubjectLoadRaw({
      period: "26-1",
      level: "college",
      instructor: "PRIANES",
    });
    assert.ok(Array.isArray(payload.list));
    assert.ok(payload.list.length > 0);
    assert.equal(payload.instDict["1"].Code, "PRIANES");
  });
});

test("the mock serves captured normalized loads when present", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sias-mock-"));
  fs.writeFileSync(
    path.join(dir, "faculties.json"),
    JSON.stringify([
      {
        facultyId: "1",
        facultyCode: "PRIANES",
        facultyName: "Prianes, Freddie B.",
        departmentCode: "CCS",
        departmentName: "College of Computer Studies",
      },
    ]),
  );
  fs.writeFileSync(
    path.join(dir, "subject-loads.json"),
    JSON.stringify({
      byInstructor: {
        PRIANES: [
          {
            subjectCode: "IT 4113",
            subjectName: "Capstone Project 2",
            sectionCode: "BSIT 4B",
            classCode: "D0016",
            subjectUnits: "3.00",
            lectureUnits: "0.00",
            laboratoryUnits: "3.00",
            lectureHours: 0,
            laboratoryHours: 3,
            classSchedules: [{ type: "Laboratory" }],
          },
        ],
      },
    }),
  );

  const app = createMockSiasApp({ fixtureDir: dir });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const { port } = server.address();
    const client = new SiasClient({
      baseUrl: `http://127.0.0.1:${port}`,
      username: "mock",
      password: "mock",
    });
    await client.login();
    const rows = await client.getSubjectLoad({
      period: "26-1",
      level: "college",
      instructor: "PRIANES",
    });

    assert.equal(rows.length, 1);
    assert.equal(rows[0].subjectCode, "IT 4113");
    assert.equal(rows[0].lectureHours, 0);
    assert.equal(rows[0].laboratoryHours, 3);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the mock rejects an unknown instructor like SIAS does", async () => {
  await withMock(async (baseUrl) => {
    const client = new SiasClient({
      baseUrl,
      username: "mock",
      password: "mock",
    });
    await client.login();
    await assert.rejects(
      client.getSubjectLoadRaw({ instructor: "NOPE123" }),
      /Instructor code NOPE123 doesn't exist/,
    );
  });
});

test("the mock exposes student curriculum data", async () => {
  await withMock(async (baseUrl) => {
    const client = new SiasClient({
      baseUrl,
      username: "mock",
      password: "mock",
    });
    await client.login();
    const payload = await client.request("/student-curriculum/", {
      query: { student: "MOCK-1" },
    });
    assert.equal(payload.studentId, "MOCK-1");
    assert.ok(Array.isArray(payload.curriculumSegments));
  });
});
