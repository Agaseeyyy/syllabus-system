const test = require("node:test");
const assert = require("node:assert/strict");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");

function field(name, role, binding, overrides = {}) {
  return { name, label: name, binding, valueSource: "user",
    semantic: { confirmed: true, role }, ...overrides };
}

const structure = {
  variables: [
    { name: "course_description", label: "Course Description", valueSource: "course", locked: true,
      binding: "course_description", semantic: { id: "description-id", confirmed: true, role: "course_description" } },
    { name: "authored", label: "Authored", valueSource: "user",
      semantic: { id: "authored-id", confirmed: true, role: "generic" } },
  ],
  loops: [
    {
      name: "program_outcomes",
      label: "Program Outcomes",
      valueSource: "program",
      locked: true,
      semantic: { id: "program-id", confirmed: true, role: "program_outcomes" },
      fields: [
        field("outcome", "program_outcome", "program_outcomes", { valueSource: "program", locked: true, label: "Program Outcomes" }),
        field("indicator", "program_indicator", "program_indicators", { valueSource: "program", locked: true, label: "Program Indicators" }),
      ],
    },
    {
      name: "course_outcomes",
      label: "Course Outcomes",
      valueSource: "user",
      semantic: { id: "course-id", confirmed: true, role: "course_outcomes" },
      fields: [
        field("course_outcome", "course_outcome", "course_outcomes", { label: "Course Outcomes" }),
        field("course_indicator", "outcome_indicator", "outcome_indicator", { label: "Course Indicators" }),
      ],
    },
  ],
};

const currentContents = {
  course_description: "<p>Networks.</p>",
  authored: "<p>Existing paragraph.</p>",
  program_outcomes: Array.from({ length: 6 }, (_, index) => ({ outcome: `PO${index + 1}`, indicator: `PI${index + 1}` })),
  course_outcomes: Array.from({ length: 5 }, (_, index) => ({ course_outcome: `CO${index + 1}`, course_indicator: `CI${index + 1}` })),
};

function plannerInput(args) {
  return JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
}

function plannerReply(reply, counter) {
  return async args => {
    if (args.systemPrompt.startsWith("Resolve an instructor")) {
      counter.calls += 1;
      counter.input = plannerInput(args);
      return reply(counter.input);
    }
    throw new Error("the value stage must not run for a managed refusal");
  };
}

test("the planner manifest names program-managed and course-metadata entries even for a bounded key set", async () => {
  const counter = { calls: 0, input: null };
  await assert.rejects(
    require("../src/modules/ai/generation/operation-run").runOperationUpdate({
      instruction: "Revise program indicator 6.",
      keys: ["course_outcomes"],
      currentContents,
      structure,
      locked: new Set(["program_outcomes", "course_description"]),
      course: { title: "Networking" },
      planningContext: {},
      callModel: plannerReply(() => ({ outcome: "unsupported", message: "Program-managed.", managedKind: "program_indicator" }), counter),
    }),
    error => {
      assert.equal(error.statusCode ?? error.status, 422);
      assert.equal(error.requiresClarification, true);
      assert.equal(error.clarificationKind, "locked_field");
      assert.equal(error.clarificationAction.type, "locked_field");
      assert.match(error.message, /^(The )?program indicator is program-managed and locked\./);
      return true;
    },
  );
  assert.equal(counter.calls, 1, "one planner call, no retry");
  const reasons = counter.input.managed.map(entry => entry.reason);
  assert.ok(reasons.includes("program_managed"), "program entry is listed");
  assert.ok(reasons.includes("course_metadata"), "course metadata is listed");
  assert.ok(counter.input.managed.some(entry => entry.key === "course_description"));
});

test("a plan that also names a managed kind is refused before any operation is created", async () => {
  const counter = { calls: 0, input: null };
  await assert.rejects(
    require("../src/modules/ai/generation/operation-run").runOperationUpdate({
      instruction: "Revise program outcome 6.",
      keys: ["course_outcomes"],
      currentContents,
      structure,
      locked: new Set(["program_outcomes", "course_description"]),
      course: { title: "Networking" },
      planningContext: {},
      callModel: plannerReply(input => {
        const cell = input.catalogue[0].rows[0].cells[1];
        return {
          outcome: "plan",
          message: null,
          managedKind: "program_outcome",
          citationRequest: defaultCitationRequest(),
          operations: [{ kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null,
            position: "end", findText: null, mark: null, listType: null, count: 1,
            instruction: "Edit CI1." }],
        };
      }, counter),
    }),
    error => {
      assert.equal(error.statusCode ?? error.status, 422);
      assert.equal(error.clarificationKind, "locked_field");
      assert.match(error.message, /program-managed and locked/);
      return true;
    },
  );
  assert.equal(counter.calls, 1);
});

test("course metadata from the planner maps to the read-only clarification", async () => {
  const counter = { calls: 0, input: null };
  await assert.rejects(
    require("../src/modules/ai/generation/operation-run").runOperationUpdate({
      instruction: "Update the course description.",
      keys: ["course_outcomes"],
      currentContents,
      structure,
      locked: new Set(["program_outcomes", "course_description"]),
      course: { title: "Networking" },
      planningContext: {},
      callModel: plannerReply(() => ({ outcome: "unsupported", message: "Metadata.", managedKind: "course_metadata" }), counter),
    }),
    error => {
      assert.equal(error.statusCode ?? error.status, 422);
      assert.equal(error.clarificationKind, "read_only_metadata");
      assert.match(error.message, /is course metadata, not a syllabus section/);
      return true;
    },
  );
  assert.equal(counter.calls, 1);
});

test("an ordinary plan with managedKind null keeps the existing planner behavior", async () => {
  const counter = { calls: 0, input: null };
  const result = await require("../src/modules/ai/generation/operation-run").runOperationUpdate({
    instruction: "Revise the existing paragraph.",
    keys: ["authored"],
    currentContents,
    structure,
    locked: new Set(["program_outcomes", "course_description"]),
    course: { title: "Networking" },
    planningContext: {},
    callModel: async args => {
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        counter.calls += 1;
        const input = plannerInput(args);
        counter.input = input;
        assert.ok(Array.isArray(input.managed) && input.managed.length > 0);
        const block = input.catalogue[0].targets.find(target => target.kind === "block");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(),
          operations: [{ kind: "replace_text", targetId: block.id, selectionIds: [], anchorId: null,
            position: "end", findText: null, mark: null, listType: null, count: 1,
            instruction: "Rewrite the paragraph." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const input = plannerInput(args);
      return { values: [{ operationId: input.tasks[0].operation.id, value: "Revised paragraph." }] };
    },
  });
  assert.equal(counter.calls, 1);
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0].targetSection, "authored");
  assert.ok(!("managedKind" in (result.groups[0].changes ?? {})));
});
