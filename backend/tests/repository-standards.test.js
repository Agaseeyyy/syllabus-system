const test = require("node:test");
const assert = require("node:assert/strict");
const { prepareRepositoryStandards } = require("../src/modules/syllabus/utils/repository-standards");
const { resolveStandardFields } = require("../src/modules/settings/standard-fields");

const structure = {
  variables: [{ name: "summary", binding: "course_description", valueSource: "user" }],
  loops: [{ name: "outcomes", binding: "program_outcomes", fields: [
    { name: "po", binding: "program_outcomes", valueSource: "program", locked: true },
    { name: "pi", binding: "program_indicators", valueSource: "program", locked: true },
    { name: "activity", binding: "learning_activities", valueSource: "user" },
  ] }],
};
const context = {
  programId: "program", revision: "current", readiness: [],
  outcomes: ["a", "b"].map(id => ({ id, code: `PO-${id}`, text: `Outcome ${id}`,
    indicators: [{ id: `pi-${id}`, code: `PI-${id}`, text: `Current indicator ${id}` }] })),
  grading: { classStanding: 50, examination: 30, project: 20 }, signatories: {}, choiceCatalogs: [],
};
const source = {
  standardsSnapshot: null,
  selectedProgramOutcomes: [{ id: "PO1", text: "Outcome b" }, { id: "PO2", text: "Outcome a" }],
  template: { structure: {
    variables: [{ name: "description", binding: "course_description" }],
    loops: [{ name: "old_outcomes", binding: "program_outcomes", fields: [
      { name: "old_po", binding: "program_outcomes", locked: true },
      { name: "old_pi", binding: "program_indicators", locked: true },
      { name: "exercise", binding: "learning_activities" },
    ] }],
  } },
  contents: { description: "Keep the authored description", old_outcomes: [
    { old_po: "<p><strong>PO1:</strong> Outcome b</p>", old_pi: "Obsolete indicator", exercise: "B exercise" },
    { old_po: "PO2: Outcome a", old_pi: "Obsolete indicator", exercise: "A exercise" },
  ] },
};

test("PO and PI codes alone are bold in scalar and stacked values even without a richText flag", () => {
  const richContext = { ...context, outcomes: [{ ...context.outcomes[0], text: "Use <tools> & evidence", indicators: [{ ...context.outcomes[0].indicators[0], text: "Explain <results> & limitations" }] }] };
  const mapped = { variables: [{ name: "scalar", binding: "program_outcomes", valueSource: "program" }], loops: [{ ...structure.loops[0], outcomeLayout: "stacked_cell" }] };
  const result = resolveStandardFields({ contents: {}, structure: mapped, context: richContext, selectedIds: ["a"] });
  assert.equal(result.contents.scalar, "<p><strong>PO1:</strong> Use &lt;tools&gt; &amp; evidence</p>");
  assert.equal(result.contents.outcomes[0].pi, "<p><strong>PI1:</strong> Explain &lt;results&gt; &amp; limitations</p>");
});

test("legacy repository adoption preserves renamed authored fields by exact bindings and PO identity", async () => {
  const prepared = await prepareRepositoryStandards(source, structure, context);
  assert.deepEqual(prepared.snapshot.rowIdentities.outcomes, ["b", "a"]);
  assert.deepEqual(prepared.selectedProgramOutcomeIds, ["b", "a"]);
  const resolved = resolveStandardFields({
    contents: prepared.contents, structure, context, selectedIds: ["a", "b"], previousSnapshot: prepared.snapshot,
  });
  assert.equal(resolved.contents.summary, "Keep the authored description");
  assert.deepEqual(resolved.contents.outcomes.map(row => row.activity), ["A exercise", "B exercise"]);
  assert.equal(resolved.contents.outcomes[0].pi, "<p><strong>PI1:</strong> Current indicator a</p>");
  assert.deepEqual(source.contents.old_outcomes.map(row => row.exercise), ["B exercise", "A exercise"]);
});

test("null legacy snapshots cannot silently clear authored PO cells", () => {
  assert.throws(() => resolveStandardFields({
    contents: { outcomes: [{ po: "PO1: Outcome a", activity: "Authored exercise" }] },
    structure, context, selectedIds: ["a"], previousSnapshot: null,
  }), error => error.status === 409 && /row associations/.test(error.message));
});

test("unmatched or ambiguous legacy outcome rows require review rather than positional mapping", async () => {
  const changed = structuredClone(source);
  changed.contents.old_outcomes[0].old_po = "PO1: A different outcome";
  await assert.rejects(prepareRepositoryStandards(changed, structure, context), error => error.status === 409 && /row 1/.test(error.message));
  const duplicate = { ...context, outcomes: [...context.outcomes, { ...context.outcomes[1], id: "another-b" }] };
  await assert.rejects(prepareRepositoryStandards(source, structure, duplicate), /row associations/);
  assert.equal(changed.contents.old_outcomes[0].exercise, "B exercise");
});

test("a source field with authored content cannot disappear during template adoption", async () => {
  const changed = structuredClone(source);
  changed.template.structure.loops[0].fields.push({ name: "assessment" });
  changed.contents.old_outcomes[0].assessment = "Keep this assessment";
  await assert.rejects(prepareRepositoryStandards(changed, structure, context), /old_outcomes.assessment/);
});

test("managed repository copies retain stable identities when catalog wording changes", async () => {
  const changed = structuredClone(source);
  changed.standardsSnapshot = { programId: "program", rowIdentities: { old_outcomes: ["b", "a"] } };
  const revisedContext = { ...context, outcomes: context.outcomes.map(outcome => ({ ...outcome, text: `Revised ${outcome.text}` })) };
  const prepared = await prepareRepositoryStandards(changed, structure, revisedContext);
  const resolved = resolveStandardFields({ contents: prepared.contents, structure, context: revisedContext,
    selectedIds: prepared.selectedProgramOutcomeIds, previousSnapshot: prepared.snapshot });
  assert.equal(resolved.contents.outcomes[0].activity, "B exercise");
  assert.equal(resolved.contents.outcomes[0].po, "<p><strong>PO1:</strong> Revised Outcome b</p>");
});

test("choice option identities follow a renamed field with the same catalog binding", async () => {
  const choiceSource = { ...source,
    template: { structure: { variables: [{ name: "old_sdgs", binding: "sdg_focus", valueSource: "choice" }] } },
    contents: { old_sdgs: "SDG 4: Quality Education" }, choiceSelections: { old_sdgs: ["SDG4"] },
  };
  const prepared = await prepareRepositoryStandards(choiceSource,
    { variables: [{ name: "sdgs", binding: "sdg_focus", valueSource: "choice" }], loops: [] }, context);
  assert.deepEqual(prepared.choiceSelections, { sdgs: ["SDG4"] });
});
