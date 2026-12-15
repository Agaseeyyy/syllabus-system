const test = require("node:test");
const assert = require("node:assert/strict");

// The service composes two heavy modules (Prisma-backed syllabus lookup and the
// model-backed pass). Both edges are stubbed through the require cache so this
// test proves the CONTRACT: opt-in, editable drafts only, non-blocking failure.
const syllabusServicePath = require.resolve("../src/modules/syllabus/syllabus.service");
const annotationsPath = require.resolve("../src/modules/annotations");
const servicePath = require.resolve("../src/modules/syllabus/services/annotations.service");

let passResult = null;
const passCalls = [];
require.cache[syllabusServicePath] = {
  id: syllabusServicePath, filename: syllabusServicePath, loaded: true,
  exports: {},
};
require.cache[annotationsPath] = {
  id: annotationsPath, filename: annotationsPath, loaded: true,
  exports: {
    mapDocumentAnnotations: async (contents, structure) => {
      passCalls.push({ contents, structure });
      return passResult;
    },
  },
};

const { annotateSyllabusContents } = require(servicePath);
const SYLLABUS_SERVICE = require(syllabusServicePath);
const STRUCTURE = { variables: [{ name: "course_description" }], loops: [] };
const CONTENTS = { course_description: "<p>gender and development</p>" };

const UPDATED_AT = new Date("2026-01-01T00:00:00.000Z");

function stubSyllabus(status = "DRAFT") {
  SYLLABUS_SERVICE.findSyllabusById = async () => ({
    status, contents: CONTENTS, updatedAt: UPDATED_AT, template: { structure: STRUCTURE },
  });
}

function fakeClient({ match = 1 } = {}) {
  const calls = { updateMany: [], findUnique: [] };
  return {
    calls,
    syllabus: {
      updateMany: async args => { calls.updateMany.push(args); return { count: match }; },
      findUnique: async args => { calls.findUnique.push(args); return { updatedAt: new Date("2026-01-02T00:00:00.000Z") }; },
    },
  };
}

test("the action annotates an editable draft and summarises the marks", async () => {
  stubSyllabus();
  passCalls.length = 0;
  passResult = {
    contents: { course_description: '<p><span data-annotation="gad">gender and development</span></p>' },
    mappings: [{ section: "course_description", field: "course_description", annotations: [{ key: "gad" }, { key: "sdg" }] }],
    issues: ["1 annotation quote(s) were not found in course_description."],
  };

  const client = fakeClient();
  const result = await annotateSyllabusContents("syllabus_1", { id: "user_1" }, CONTENTS, client);

  assert.equal(result.persisted, true, "the mapped contents are written server-side");
  assert.equal(client.calls.updateMany[0].where.updatedAt, UPDATED_AT, "the write is guarded by the version the pass read");
  assert.match(JSON.stringify(client.calls.updateMany[0].data.contents), /data-annotation/);
  assert.deepEqual(result.applied, { sdg: 1, gad: 1, ai: 0 });
  assert.equal(result.mappingCount, 1);
  assert.equal(result.issues.length, 1);
  assert.match(result.contents.course_description, /data-annotation="gad"/);
  assert.equal(passCalls[0].structure, STRUCTURE, "the syllabus structure drives the pass");
});

test("custom dimension keys are counted alongside the built-ins", async () => {
  stubSyllabus();
  passResult = {
    contents: CONTENTS,
    mappings: [{ section: "course_description", field: "course_description", annotations: [{ key: "qafix" }, { key: "qafix" }, { key: "ai" }] }],
    issues: [],
  };
  const result = await annotateSyllabusContents("syllabus_1", { id: "user_1" }, CONTENTS, fakeClient());
  assert.deepEqual(result.applied, { sdg: 0, gad: 0, ai: 1, qafix: 2 });
});

test("only editable drafts can be annotated", async () => {
  stubSyllabus("APPROVED");
  await assert.rejects(() => annotateSyllabusContents("syllabus_1", { id: "user_1" }, CONTENTS), /editable drafts/);
});

test("a failed pass returns the posted contents untouched", async () => {
  stubSyllabus();
  passResult = { contents: CONTENTS, mappings: [], issues: ["Annotation mapping was skipped: provider unavailable"] };

  const result = await annotateSyllabusContents("syllabus_1", { id: "user_1" }, CONTENTS);

  assert.equal(result.contents, CONTENTS);
  assert.deepEqual(result.applied, { sdg: 0, gad: 0, ai: 0 });
  assert.equal(result.mappingCount, 0);
});

test("a lost guarded write is reported instead of a silent success", async () => {
  stubSyllabus();
  passResult = {
    contents: { course_description: '<p><span data-annotation="gad">gender and development</span></p>' },
    mappings: [{ section: "course_description", field: "course_description", annotations: [{ key: "gad" }] }],
    issues: [],
  };
  const client = fakeClient({ match: 0 });
  const result = await annotateSyllabusContents("syllabus_1", { id: "user_1" }, CONTENTS, client);

  assert.equal(result.persisted, false, "a concurrent autosave wins: nothing was written");
  assert.equal(result.updatedAt, null, "no new version is adopted");
  assert.equal(result.applied.gad, 1, "the caller still sees what the model produced");
  assert.equal(client.calls.findUnique.length, 0);
});
