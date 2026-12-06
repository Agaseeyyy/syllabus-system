const test = require("node:test");
const assert = require("node:assert/strict");
const { defaultCitationRequest } = require("../src/modules/ai/references/citation-policy");
const { buildOperationDocument } = require("../src/modules/ai/generation/operation-document");
const { buildManagedManifest } = require("../src/modules/ai/generation/request-entities");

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

test("the planner managed list is derived from the same manifest as the strategy gate", () => {
  const rev4 = {
    variables: [
      { name: "course_description", label: "Course Description", valueSource: "course",
        binding: "course_description", semantic: { confirmed: true, role: "generic" } },
    ],
    loops: [
      {
        name: "constructive_alignment_matrix",
        label: "Constructive Alignment Matrix",
        semantic: { confirmed: true, role: "alignment" },
        fields: [
          { name: "program_outcome", label: "Program Outcomes", binding: "program_outcomes",
            valueSource: "program", semantic: { confirmed: true, role: "program_outcome" } },
          { name: "program_indicator", label: "Program Indicators", binding: "program_indicators",
            valueSource: "program", semantic: { confirmed: true, role: "program_indicator" } },
        ],
      },
      {
        name: "course_outcomes_alignment",
        label: "Course Outcomes Alignment",
        semantic: { confirmed: true, role: "alignment" },
        fields: [
          { name: "course_outcome", label: "Course Outcomes", binding: "course_outcomes",
            valueSource: "user", semantic: { confirmed: true, role: "course_outcome" } },
          { name: "course_indicator", label: "Course Indicators",
            semantic: { confirmed: true, role: "generic" } },
        ],
      },
    ],
  };
  const contents = {
    course_description: "<p>Networks.</p>",
    constructive_alignment_matrix: [{ program_outcome: "PO1", program_indicator: "PI1" }],
    course_outcomes_alignment: [{ course_outcome: "CO1", course_indicator: "CI1" }],
  };
  const manifest = buildManagedManifest(rev4, { lockedFields: {} });
  const document = buildOperationDocument({ contents, structure: rev4, keys: [], locked: new Set() });
  const managedByKey = new Map(document.managed.map(entry => [entry.key, entry]));

  for (const entry of manifest.program) {
    assert.equal(managedByKey.get(entry.key)?.reason, "program_managed", entry.key);
  }
  for (const entry of manifest.readOnlyMetadata) {
    assert.equal(managedByKey.get(entry.key)?.reason, "course_metadata", entry.key);
  }
  const manifestProgramKeys = new Set(manifest.program.map(entry => entry.key));
  for (const entry of document.managed.filter(candidate => candidate.reason === "program_managed")) {
    assert.ok(manifestProgramKeys.has(entry.key), `planner-only program entry: ${entry.key}`);
  }
  assert.ok(document.managedKeys.includes("constructive_alignment_matrix"), "loop prefix is targetable for the guard");
});

test("a locked role-less non-program loop is listed as locked, not as a program outcome", () => {
  const structure = {
    variables: [],
    loops: [{
      name: "course_requirements",
      label: "Course Requirements",
      fields: [{ name: "item", label: "Item" }],
    }],
  };
  const document = buildOperationDocument({
    contents: { course_requirements: [{ item: "Textbook" }] },
    structure,
    keys: [],
    locked: new Set(["course_requirements"]),
  });
  const entry = document.managed.find(candidate => candidate.key === "course_requirements");
  assert.equal(entry.reason, "locked");
  assert.ok(!document.managed.some(candidate =>
    candidate.reason === "program_managed" && candidate.key === "course_requirements"));
});

test("a plan targeting an editable program-role variable is refused, not executed", async () => {
  const editableProgram = {
    variables: [{
      name: "program_note",
      label: "Program Note",
      valueSource: "user",
      aiConfig: { enabled: true },
      semantic: { id: "program-note-id", confirmed: true, role: "program_outcome" },
    }],
    loops: [],
  };
  const counter = { calls: 0, input: null };
  await assert.rejects(
    require("../src/modules/ai/generation/operation-run").runOperationUpdate({
      instruction: "Revise the program note.",
      keys: [],
      currentContents: { program_note: "<p>PO1</p>" },
      structure: editableProgram,
      locked: new Set(),
      course: { title: "Networking" },
      planningContext: {},
      callModel: async args => {
        if (args.systemPrompt.startsWith("Resolve an instructor")) {
          counter.calls += 1;
          counter.input = plannerInput(args);
          const section = counter.input.catalogue.find(entry => entry.sectionId === "program-note-id");
          return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(),
            operations: [{ kind: "replace_text", targetId: section.id, selectionIds: [], anchorId: null,
              position: "end", findText: null, mark: null, listType: null, count: 1,
              instruction: "Rewrite the program note." }] };
        }
        throw new Error("the value stage must not run for a managed refusal");
      },
    }),
    error => {
      assert.equal(error.statusCode ?? error.status, 422);
      assert.equal(error.clarificationKind, "locked_field");
      assert.match(error.message, /program outcome is program-managed and locked/i);
      return true;
    },
  );
  assert.equal(counter.calls, 1);
});

test("a plan targeting the rev4 alignment matrix section is refused with the typed program clarification", async () => {
  const rev4 = {
    variables: [],
    loops: [{
      name: "constructive_alignment_matrix",
      label: "Constructive Alignment Matrix",
      semantic: { id: "matrix-id", confirmed: true, role: "alignment" },
      fields: [
        field("program_outcome", "program_outcome", "program_outcomes", { valueSource: "program", label: "Program Outcomes" }),
        field("program_indicator", "program_indicator", "program_indicators", { valueSource: "program", label: "Program Indicators" }),
        field("course_outcome", "course_outcome", "course_outcomes", { label: "Course Outcomes" }),
      ],
    }],
  };
  const contents = {
    constructive_alignment_matrix: [{ program_outcome: "PO1", program_indicator: "PI1", course_outcome: "CO1" }],
  };
  const counter = { calls: 0, input: null };
  await assert.rejects(
    require("../src/modules/ai/generation/operation-run").runOperationUpdate({
      instruction: "Revise the alignment matrix.",
      keys: [],
      currentContents: contents,
      structure: rev4,
      locked: new Set(),
      course: { title: "Networking" },
      planningContext: {},
      callModel: async args => {
        if (args.systemPrompt.startsWith("Resolve an instructor")) {
          counter.calls += 1;
          counter.input = plannerInput(args);
          const section = counter.input.catalogue.find(entry => entry.sectionId === "matrix-id");
          return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(),
            operations: [{ kind: "replace_text", targetId: section.id, selectionIds: [], anchorId: null,
              position: "end", findText: null, mark: null, listType: null, count: 1,
              instruction: "Rewrite the matrix." }] };
        }
        throw new Error("the value stage must not run for a managed refusal");
      },
    }),
    error => {
      assert.equal(error.statusCode ?? error.status, 422);
      assert.equal(error.clarificationKind, "locked_field");
      assert.match(error.message, /program outcome is program-managed and locked/i);
      return true;
    },
  );
  assert.equal(counter.calls, 1);
});

test("a plan targeting an editable course cell in a mixed alignment loop is allowed", async () => {
  const rev4 = {
    variables: [],
    loops: [{
      name: "constructive_alignment_matrix",
      label: "Constructive Alignment Matrix",
      semantic: { id: "matrix-id", confirmed: true, role: "alignment" },
      fields: [
        field("program_outcome", "program_outcome", "program_outcomes", { valueSource: "program", label: "Program Outcomes" }),
        field("program_indicator", "program_indicator", "program_indicators", { valueSource: "program", label: "Program Indicators" }),
        field("course_outcome", "course_outcome", "course_outcomes", { label: "Course Outcomes" }),
      ],
    }],
  };
  const contents = {
    constructive_alignment_matrix: [{ program_outcome: "PO1", program_indicator: "PI1", course_outcome: "CO1" }],
  };
  const counter = { calls: 0 };
  const result = await require("../src/modules/ai/generation/operation-run").runOperationUpdate({
    instruction: "Revise the course outcome cell.",
    keys: ["constructive_alignment_matrix"],
    currentContents: contents,
    structure: rev4,
    locked: new Set(),
    course: { title: "Networking" },
    planningContext: {},
    callModel: async args => {
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        counter.calls += 1;
        const input = plannerInput(args);
        const section = input.catalogue.find(entry => entry.sectionId === "matrix-id");
        const cell = section.rows[0].cells.find(candidate => candidate.label === "Course Outcomes");
        return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(),
          operations: [{ kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null,
            position: "end", findText: null, mark: null, listType: null, count: 1,
            instruction: "Rewrite the course outcome." }] };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const input = plannerInput(args);
      return { values: [{ operationId: input.tasks[0].operation.id, value: "Revised CO1." }] };
    },
  });
  assert.equal(counter.calls, 1);
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0].targetSection, "constructive_alignment_matrix");
});

test("a plan targeting a managed program section is refused with the typed locked clarification", async () => {
  const counter = { calls: 0, input: null };
  await assert.rejects(
    require("../src/modules/ai/generation/operation-run").runOperationUpdate({
      instruction: "Revise program indicator 1.",
      keys: [],
      currentContents,
      structure,
      locked: new Set(["program_outcomes", "course_description"]),
      course: { title: "Networking" },
      planningContext: {},
      callModel: async args => {
        if (args.systemPrompt.startsWith("Resolve an instructor")) {
          counter.calls += 1;
          counter.input = plannerInput(args);
          const section = counter.input.catalogue.find(entry => entry.sectionId === "program-id");
          return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(),
            operations: [{ kind: "replace_text", targetId: section.id, selectionIds: [], anchorId: null,
              position: "end", findText: null, mark: null, listType: null, count: 1,
              instruction: "Edit the program indicator." }] };
        }
        throw new Error("the value stage must not run for a managed refusal");
      },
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

test("a plan targeting course metadata is refused with the typed read-only clarification", async () => {
  const counter = { calls: 0, input: null };
  await assert.rejects(
    require("../src/modules/ai/generation/operation-run").runOperationUpdate({
      instruction: "Update the course description.",
      keys: [],
      currentContents,
      structure,
      locked: new Set(["program_outcomes", "course_description"]),
      course: { title: "Networking" },
      planningContext: {},
      callModel: async args => {
        if (args.systemPrompt.startsWith("Resolve an instructor")) {
          counter.calls += 1;
          counter.input = plannerInput(args);
          const section = counter.input.catalogue.find(entry => entry.sectionId === "description-id");
          const text = section.targets.find(target => target.kind === "text" || target.kind === "block");
          return { outcome: "plan", message: null, citationRequest: defaultCitationRequest(),
            operations: [{ kind: "replace_text", targetId: text.id, selectionIds: [], anchorId: null,
              position: "end", findText: null, mark: null, listType: null, count: 1,
              instruction: "Rewrite the course description." }] };
        }
        throw new Error("the value stage must not run for a managed refusal");
      },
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
