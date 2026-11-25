const test = require("node:test");
const assert = require("node:assert/strict");

const {
  captureClient,
  captureFaculties,
} = require("../src/modules/sias/capture");

function payload() {
  return {
    list: [],
    sectionDict: {},
    subjectDict: {},
    instDict: {
      "772": { Code: "PRIANES", Name: "Prianes, Freddie B." },
    },
  };
}

test("derives the department faculty list from instDict", () => {
  assert.deepEqual(captureFaculties(payload()), [
    { facultyCode: "PRIANES", facultyName: "Prianes, Freddie B." },
  ]);
});

test("serves the captured payload as the subject load", async () => {
  const captured = payload();
  const client = captureClient(captured);
  assert.equal(await client.getSubjectLoad(), captured);
  assert.equal((await client.getFaculties()).length, 1);
});

test("does not invent faculties for a normalized array", () => {
  assert.deepEqual(captureFaculties([]), []);
});
