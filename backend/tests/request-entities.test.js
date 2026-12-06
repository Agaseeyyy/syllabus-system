const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildManagedManifest,
  resolveRequestEntities,
  entityClarification,
  canonicalRoleLabel,
} = require("../src/modules/ai/generation/request-entities");

function field(name, role, binding = role, overrides = {}) {
  return { name, label: overrides.label ?? name, binding, valueSource: "user",
    semantic: { confirmed: true, role }, ...overrides };
}

const structure = {
  variables: [
    { name: "course_description", label: "Course Description", valueSource: "course", locked: true,
      binding: "course_description", semantic: { confirmed: true, role: "course_description" } },
    { name: "course_title", label: "Course Title", valueSource: "course", locked: true,
      binding: "course_title", semantic: { confirmed: true, role: "course_title" } },
    { name: "course_code", label: "Course Code", valueSource: "course", locked: true,
      binding: "course_code", semantic: { confirmed: true, role: "course_code" } },
  ],
  loops: [
    {
      name: "program_outcomes",
      label: "Program Outcomes",
      valueSource: "program",
      locked: true,
      semantic: { confirmed: true, role: "program_outcomes" },
      fields: [
        field("outcome", "program_outcome", "program_outcomes", { valueSource: "program", locked: true, label: "Program Outcomes" }),
        field("indicator", "program_indicator", "program_indicators", { valueSource: "program", locked: true, label: "Program Indicators" }),
      ],
    },
    {
      name: "course_outcomes",
      label: "Course Outcomes",
      valueSource: "user",
      semantic: { confirmed: true, role: "course_outcomes" },
      fields: [
        field("course_outcome", "course_outcome", "course_outcomes", { label: "Course Outcomes" }),
        field("course_indicator", "outcome_indicator", "outcome_indicator", { label: "Course Indicators" }),
      ],
    },
    {
      name: "alignment",
      label: "Alignment",
      valueSource: "user",
      semantic: { confirmed: true, role: "alignment" },
      fields: [
        field("aligned_outcome", "course_outcome", "course_outcomes", { label: "Aligned Outcome" }),
        field("assessment", "assessment", "assessment", { label: "Assessment" }),
      ],
    },
  ],
};

const currentContents = {
  course_description: "<p>Networks.</p>",
  course_title: "<p>Networking 2</p>",
  course_code: "<p>IT 316</p>",
  program_outcomes: [{}, {}, {}, {}, {}, {}],
  course_outcomes: [
    { course_outcome: "CO1", course_indicator: "CI1" },
    { course_outcome: "CO2", course_indicator: "CI2" },
    { course_outcome: "CO3", course_indicator: "CI3" },
    { course_outcome: "CO4", course_indicator: "CI4" },
    { course_outcome: "CO5", course_indicator: "CI5" },
  ],
  alignment: [{ aligned_outcome: "CO1", assessment: "Exam" }],
};

const selectedProgramOutcomes = [{ id: "PO1" }, { id: "PO2" }, { id: "PO3" }, { id: "PO4" }, { id: "PO5" }, { id: "PO6" }];

test("managed manifest lists program, metadata, and writable course collections", () => {
  const manifest = buildManagedManifest(structure, { lockedFields: { program_outcomes: [], course_description: "" } });
  const programKinds = manifest.program.map(entry => entry.kind);
  assert.ok(programKinds.includes("program_outcome"), "program outcomes are named");
  assert.ok(programKinds.includes("program_indicator"), "program indicators are named");
  const metadataFields = manifest.readOnlyMetadata.map(entry => entry.metadataField);
  assert.deepEqual(metadataFields, ["description", "title", "code"]);
  const course = manifest.courseCollections.find(collection => collection.key === "course_outcomes");
  assert.deepEqual(course.fields.map(entry => entry.kind), ["course_outcome", "course_indicator"]);
  assert.equal(JSON.stringify(manifest).includes("program_outcomes.outcome"), true);
});

test("a program outcome is locked and named canonically", () => {
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [{ phrase: "program outcome 6", kind: "program_outcome", ordinal: 6, metadataField: null }] },
    structure,
    currentContents,
    selectedProgramOutcomes,
  });
  assert.equal(verdict.verdict, "locked");
  const descriptor = entityClarification(verdict);
  assert.equal(descriptor.clarificationKind, "locked_field");
  assert.equal(
    descriptor.message,
    "Program outcome 6 is program-managed and locked. SAM cannot edit program outcomes or indicators here. Update the program standards, then regenerate.",
  );
});

test("a program indicator is locked even when the ordinal exceeds the selection", () => {
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [{ phrase: "program indicators 6", kind: "program_indicator", ordinal: 6, metadataField: null }] },
    structure,
    currentContents,
    selectedProgramOutcomes: [{ id: "PO1" }],
  });
  assert.equal(verdict.verdict, "locked");
  const descriptor = entityClarification(verdict);
  assert.equal(descriptor.clarificationKind, "locked_field");
  assert.match(descriptor.message, /^Program indicator 6 is program-managed and locked\./);
  assert.match(descriptor.message, /This draft selects 1 program outcome\./);
});

test("course metadata is read-only and names the metadata field", () => {
  for (const [metadataField, noun] of [["description", "course description"], ["title", "course title"], ["code", "course code"]]) {
    const verdict = resolveRequestEntities({
      raw: { namedEntities: [{ phrase: noun, kind: "course_metadata", ordinal: null, metadataField }] },
      structure,
      currentContents,
      selectedProgramOutcomes,
    });
    assert.equal(verdict.verdict, "read_only");
    const descriptor = entityClarification(verdict);
    assert.equal(descriptor.clarificationKind, "read_only_metadata");
    assert.equal(
      descriptor.message,
      `The ${noun} is course metadata, not a syllabus section. Update it in the course record; SAM cannot edit it here.`,
    );
  }
});

test("a course outcome resolves to the canonical editable collection, not the alignment table", () => {
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [{ phrase: "course outcome 3", kind: "course_outcome", ordinal: 3, metadataField: null }] },
    structure,
    currentContents,
    selectedProgramOutcomes,
  });
  assert.equal(verdict.verdict, "ok");
  assert.equal(verdict.section, "course_outcomes");
});

test("a course indicator in range resolves to the course-outcomes collection", () => {
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [{ phrase: "CI5", kind: "course_indicator", ordinal: 5, metadataField: null }] },
    structure,
    currentContents,
    selectedProgramOutcomes,
  });
  assert.equal(verdict.verdict, "ok");
  assert.equal(verdict.section, "course_outcomes");
});

test("a course indicator beyond the row count is out of range with the actual count", () => {
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [{ phrase: "CI6", kind: "course_indicator", ordinal: 6, metadataField: null }] },
    structure,
    currentContents,
    selectedProgramOutcomes,
  });
  assert.equal(verdict.verdict, "out_of_range");
  assert.equal(verdict.max, 5);
  const descriptor = entityClarification(verdict);
  assert.equal(descriptor.clarificationKind, "out_of_range");
  assert.equal(
    descriptor.message,
    "Course indicator 6 does not exist; this syllabus has 5 course indicator rows. Select row 1-5.",
  );
});

test("two canonical collections for the same kind are ambiguous and named", () => {
  const twin = {
    ...structure,
    loops: [
      ...structure.loops.filter(loop => loop.name !== "course_outcomes"),
      { ...structure.loops.find(loop => loop.name === "course_outcomes"), name: "course_outcomes_a", label: "Course Outcomes A" },
      { ...structure.loops.find(loop => loop.name === "course_outcomes"), name: "course_outcomes_b", label: "Course Outcomes B" },
    ],
  };
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [{ phrase: "course outcome 1", kind: "course_outcome", ordinal: 1, metadataField: null }] },
    structure: twin,
    currentContents: { ...currentContents, course_outcomes_a: currentContents.course_outcomes, course_outcomes_b: currentContents.course_outcomes },
    selectedProgramOutcomes,
  });
  assert.equal(verdict.verdict, "ambiguous");
  const descriptor = entityClarification(verdict);
  assert.equal(descriptor.clarificationKind, "ambiguous_target");
  assert.match(descriptor.message, /Course Outcomes A/);
  assert.match(descriptor.message, /Course Outcomes B/);
});

test("an unknown entity keeps the existing could-not-map wording", () => {
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [{ phrase: "the schedule thing", kind: "unknown", ordinal: null, metadataField: null }] },
    structure,
    currentContents,
    selectedProgramOutcomes,
  });
  assert.equal(verdict.verdict, "unmapped");
  const descriptor = entityClarification(verdict);
  assert.equal(descriptor.clarificationKind, "unmapped_target");
  assert.match(descriptor.message, /could not map "the schedule thing" to a syllabus section/i);
});

test("no namedEntities is the legacy path and resolves ok", () => {
  assert.equal(resolveRequestEntities({ raw: { targets: [] }, structure, currentContents }).verdict, "ok");
  assert.equal(resolveRequestEntities({ raw: null, structure, currentContents }).verdict, "ok");
});

test("a syllabus_section entity is left to targets", () => {
  const verdict = resolveRequestEntities({
    raw: { namedEntities: [{ phrase: "learning plan", kind: "syllabus_section", ordinal: null, metadataField: null }] },
    structure,
    currentContents,
    selectedProgramOutcomes,
  });
  assert.equal(verdict.verdict, "ok");
});

test("canonical labels are singular regardless of the template label", () => {
  assert.equal(canonicalRoleLabel("program_outcome", structure), "Program outcome");
  assert.equal(canonicalRoleLabel("program_indicator", structure), "Program indicator");
  assert.equal(canonicalRoleLabel("course_outcome", structure), "Course outcome");
  assert.equal(canonicalRoleLabel("course_indicator", structure), "Course indicator");
});

test("the real template shape keeps course_description as description through its binding", () => {
  const real = {
    variables: [{
      name: "course_description",
      label: "Course Description",
      valueSource: "course",
      binding: "course_description",
      semantic: { confirmed: true, role: "generic" },
    }],
    loops: [],
  };
  const manifest = buildManagedManifest(real);
  assert.deepEqual(manifest.readOnlyMetadata.map(entry => entry.metadataField), ["description"]);
});

test("program-sourced sign-off scalars are not named as program outcomes", () => {
  const manifest = buildManagedManifest({
    variables: [{ name: "program_chair_name", label: "Reviewed:", valueSource: "program", locked: true,
      semantic: { confirmed: true, role: "generic" } }],
    loops: [],
  });
  assert.deepEqual(manifest.program, [], "a sign-off field is a locked field, never a program outcome");
});
