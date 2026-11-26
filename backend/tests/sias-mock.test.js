const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");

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
