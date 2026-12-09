const test = require("node:test");
const assert = require("node:assert/strict");

const { mapDocumentAnnotations, annotationMetadataFor } = require("../src/modules/annotations");

const STRUCTURE = {
  variables: [{ name: "course_description" }, { name: "course_title" }],
  loops: [],
};

function stubModel(annotations) {
  return async fields => ({
    fields: annotations.length ? [{ id: fields[0].id, annotations }] : [],
  });
}

test("a successful pass is carried into the group metadata beside sdgMappings", async () => {
  const contents = {
    course_description: "<p>We discuss gender and development.</p>",
    course_title: "<p>Gender and Development</p>",
  };
  const pass = await mapDocumentAnnotations(contents, STRUCTURE, {
    callModel: stubModel([{ key: "gad", quote: "gender and development" }]),
  });
  assert.equal(pass.mappings.length, 1);

  const metadata = annotationMetadataFor(pass.mappings, "course_description");
  assert.equal(metadata.annotationCount, 1, "a compact count rides along");
  assert.deepEqual(metadata.annotationMappings.map(mapping => [mapping.section, mapping.field]), [
    ["course_description", "course_description"],
  ]);
  assert.match(metadata.annotationMappings[0].content, /data-annotation="gad"/);
  assert.deepEqual(annotationMetadataFor(pass.mappings, "course_title"), {}, "other sections carry nothing");
});

test("a failed pass stores nothing at all", async () => {
  const contents = { course_description: "<p>gender and development</p>" };
  const pass = await mapDocumentAnnotations(contents, STRUCTURE, {
    callModel: async () => {
      throw new Error("provider unavailable");
    },
  });

  assert.deepEqual(pass.mappings, []);
  assert.deepEqual(annotationMetadataFor(pass.mappings, "course_description"), {},
    "no key is written when the pass produced no mapping");
});
