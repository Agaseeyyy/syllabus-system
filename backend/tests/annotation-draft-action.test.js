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

function stubSyllabus(status = "DRAFT") {
  SYLLABUS_SERVICE.findSyllabusById = async () => ({ status, contents: CONTENTS, template: { structure: STRUCTURE } });
}

test("the action annotates an editable draft and summarises the marks", async () => {
  stubSyllabus();
  passCalls.length = 0;
  passResult = {
    contents: { course_description: '<p><span data-annotation="gad">gender and development</span></p>' },
    mappings: [{ section: "course_description", field: "course_description", annotations: [{ key: "gad" }, { key: "sdg" }] }],
    issues: ["1 annotation quote(s) were not found in course_description."],
  };

  const result = await annotateSyllabusContents("syllabus_1", { id: "user_1" }, CONTENTS);

  assert.deepEqual(result.applied, { sdg: 1, gad: 1, ai: 0 });
  assert.equal(result.mappingCount, 1);
  assert.equal(result.issues.length, 1);
  assert.match(result.contents.course_description, /data-annotation="gad"/);
  assert.equal(passCalls[0].structure, STRUCTURE, "the syllabus structure drives the pass");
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
