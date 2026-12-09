const test = require("node:test");
const assert = require("node:assert/strict");

// The flag is read once at module load, so it has to be set before the require.
process.env.ANNOTATION_AI_ENABLED = "false";
const { mapDocumentAnnotations, AI_ANNOTATION_ENABLED } = require("../src/modules/annotations");

const STRUCTURE = {
  variables: [{ name: "course_description" }],
  loops: [],
};

test("ANNOTATION_AI_ENABLED=false reads as disabled", () => {
  assert.equal(AI_ANNOTATION_ENABLED, false);
});

test("a disabled pass never calls the model and reports nothing", async () => {
  const contents = { course_description: "<p>gender and development</p>" };
  let calls = 0;
  const result = await mapDocumentAnnotations(contents, STRUCTURE, {
    callModel: async () => {
      calls += 1;
      return { fields: [] };
    },
  });

  assert.equal(calls, 0, "the client is never called");
  assert.equal(result.contents, contents, "the input object comes back untouched");
  assert.deepEqual(result.mappings, []);
  assert.deepEqual(result.issues, [], "a disabled pass is silent, not an issue");
});
