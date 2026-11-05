const test = require("node:test");
const assert = require("node:assert/strict");
const { createDocumentContext } = require("../src/modules/ai/generation/document-context");
const { contentNodes } = require("../src/modules/ai/generation/content-edit");

const structure = {
  variables: [{ name: "renamed_information", binding: "course_description", semantic: { id: "description-id", role: "generic" } }],
  loops: [{ name: "arbitrary_matrix", label: "Completely different heading", semantic: { id: "plan-id", role: "learning_plan", confirmed: true }, fields: [{ name: "renamed_cell", semantic: { id: "topic-id", role: "learning_content", confirmed: true } }] }],
};
const contents = { _courseSdgIds: '["SDG4","SDG16"]', renamed_information: "Current unsaved description", arbitrary_matrix: [{ _rowId: "bbf4ae7e-58ba-43e9-acd8-8c4cfac33b69", _sdgIds: "[]", renamed_cell: "Current unsaved topic" }] };

test("partial managed snapshots preserve authored cells across arbitrary table keys", async () => {
  const { runAuthorizedUpdate } = require("../src/modules/ai/generation/update-run");
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const loop = { name: "arbitrary_schedule", valueSource: "calendar", fields: [{ name: "pinned", valueSource: "calendar" }, { name: "authored", valueSource: "user" }] };
  const schema = { variables: [], loops: [loop] };
  const value = [{ _rowId: "stable-row", pinned: "Fixed.", authored: "Old task." }];
  let operationId;
  const result = await runAuthorizedUpdate({ operationVersion: 3, instruction: "Revise the authored cell.", includeKeys: [loop.name], currentContents: { [loop.name]: value }, structure: schema, lockedFields: { [loop.name]: [{ pinned: "Fixed." }] }, deps: { callModel: async args => {
    if (args.systemPrompt.startsWith("Resolve an instructor")) {
      const section = JSON.parse(args.syllabusPrompt).catalogue[0];
      assert.deepEqual(section.actions, [], "partially managed rows remain structurally fixed");
      const cell = section.rows[0].cells[0];
      assert.ok(cell.actions.includes("replace_text"));
      return { outcome: "plan", message: null, citationRequest: require("../src/modules/ai/references/citation-policy").defaultCitationRequest(), operations: [{ kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: "Old task.", mark: null, listType: null, count: 1, instruction: "Use Observable task." }] };
    }
    if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
    operationId = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]).tasks[0].operation.id;
    return { values: [{ operationId, value: "Observable task." }] };
  } } });
  const group = result.groups[0];
  assert.deepEqual(applyOperationGroup(value, group.authorization, group.changes, schema), [{ ...value[0], authored: "Observable task." }]);
  await assert.rejects(runAuthorizedUpdate({ operationVersion: 3, instruction: "Revise the authored cell.", includeKeys: [loop.name], currentContents: { [loop.name]: value }, structure: schema, lockedFields: { [loop.name]: value }, deps: { callModel: async args => {
    assert.deepEqual(JSON.parse(args.syllabusPrompt).catalogue[0].rows[0].cells[0].actions, []);
    return { outcome: "unsupported", message: "This entire table is explicitly fixed.", operations: [] };
  } } }), error => error.reasonCode === "UNSUPPORTED_OPERATION");
});

test("semantic context tools inherit cancellation and a small selector budget", async () => {
  const controller = new AbortController();
  let calls = 0;
  const context = createDocumentContext({ structure, contents, signal: controller.signal, callModel: async args => {
    calls++;
    assert.equal(args.signal, controller.signal);
    assert.equal(args.maxTokens, 1000);
    return { sectionIds: ["plan-id"] };
  } });
  await context.tools.searchSyllabusSections.execute({ query: "Topic content" });
  controller.abort(new Error("Cancelled"));
  await assert.rejects(context.tools.searchSyllabusSections.execute({ query: "Topic content" }), /Cancelled/);
  await assert.rejects(context.tools.readSyllabusSection.execute({ sectionId: "plan-id" }), /Cancelled/);
  assert.equal(calls, 1);
});

test("nested semantic search reuses the outer generation slot instead of deadlocking", async context => {
  const queue = require("../src/modules/ai/queue");
  const llm = require("../src/modules/ai/llm/llm-call");
  const { runAuthorizedUpdate } = require("../src/modules/ai/generation/update-run");
  const limiter = new queue.ConcurrencyLimiter(1);
  context.mock.method(queue, "enqueue", ({ fn, signal }) => limiter.run(fn, signal));
  let operationId, nestedReads = 0;
  context.mock.method(llm, "generateOnce", async args => {
    if (args.systemPrompt.startsWith("Resolve an instructor")) {
      const catalogue = JSON.parse(args.syllabusPrompt).catalogue;
      const block = catalogue[0].targets.find(target => target.kind === "block");
      return { outcome: "plan", message: null, citationRequest: require("../src/modules/ai/references/citation-policy").defaultCitationRequest(), operations: [{ kind: "insert_text", targetId: block.id, selectionIds: [], anchorId: null, position: "after", findText: null, mark: null, listType: null, count: 1, instruction: "Append a paragraph: Added." }] };
    }
    if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
    if (args.systemPrompt.startsWith("Select the section IDs")) {
      nestedReads++;
      assert.equal(limiter.active, 1);
      assert.equal(args.signal.aborted, false);
      return { sectionIds: ["context-id"] };
    }
    operationId = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]).tasks[0].operation.id;
    const found = await args.tools.searchSyllabusSections.execute({ query: "Existing section" });
    assert.equal(found.sections[0].id, "context-id");
    return { values: [{ operationId, value: "Added." }] };
  });
  const result = await runAuthorizedUpdate({ operationVersion: 3, instruction: "Append a paragraph.", includeKeys: ["any_key"], currentContents: { any_key: "<p>Keep.</p>" }, structure: { variables: [{ name: "any_key", semantic: { id: "context-id", role: "generic", confirmed: true } }], loops: [] }, signal: AbortSignal.timeout(2000) });
  assert.equal(nestedReads, 1);
  assert.equal(result.groups.length, 1);
  assert.equal(limiter.active, 0);
});

test("mandatory context contains authoritative course scope and semantic fields despite renamed keys", () => {
  const context = createDocumentContext({ structure, contents });
  assert.ok(context.prompt.includes('"id":"SDG4"'));
  assert.ok(context.prompt.includes('"id":"SDG16"'));
  assert.ok(!context.prompt.includes('"id":"SDG10"'));
  assert.ok(context.prompt.includes("Current unsaved description"));
  assert.ok(context.prompt.includes('"field":"renamed_cell"'));
  assert.ok(context.readKeys.has("_courseSdgIds"));
});

test("read tools use stable section and row IDs, isolate the snapshot, and track dependencies", async () => {
  const source = structuredClone(contents);
  const context = createDocumentContext({ structure, contents: source });
  source.arbitrary_matrix[0].renamed_cell = "Changed after request";
  const read = context.tools.readSyllabusSection.execute;
  const first = await read({ sectionId: "plan-id", rowId: contents.arbitrary_matrix[0]._rowId });
  assert.equal(first.content.renamed_cell, "Current unsaved topic");
  first.content.renamed_cell = "Mutated tool response";
  assert.equal((await read({ sectionId: "plan-id", rowId: contents.arbitrary_matrix[0]._rowId })).content.renamed_cell, "Current unsaved topic");
  assert.ok(context.readKeys.has("arbitrary_matrix"));
  assert.ok((await read({ sectionId: "other-syllabus-id" })).error);
  assert.ok((await read({ sectionId: "plan-id", rowId: "unknown" })).error);
});

test("semantic search delegates meaning to the model and rejects invented manifest IDs", async () => {
  let calls = 0;
  const context = createDocumentContext({ structure, contents, callModel: async args => {
    calls++;
    assert.equal(args.tools && Object.keys(args.tools).length, 0);
    assert.ok(args.syllabusPrompt.includes("learning_content"));
    return { sectionIds: calls === 1 ? ["plan-id"] : ["invented"] };
  } });
  const search = context.tools.searchSyllabusSections.execute;
  assert.equal((await search({ query: "Where are the weekly learning experiences?" })).sections[0].id, "plan-id");
  await assert.rejects(search({ query: "Unknown section" }));
});

test("private row identities and SDG selections are never editable text nodes", () => {
  assert.deepEqual(contentNodes(contents.arbitrary_matrix).map(node => node.field), ["renamed_cell"]);
});

test("generation can obtain the same authoritative scope from curriculum context", () => {
  const context = createDocumentContext({ structure, contents: {}, curriculumContext: { courseSdgIds: ["SDG9"] } });
  assert.ok(context.prompt.includes('"label":"(9) Industry, Innovation and Infrastructure"'));
});

test("the shared output gate rejects unselected goals before they can be presented", () => {
  const context = createDocumentContext({ structure, contents });
  assert.throws(() => context.validate({ arbitrary_matrix: [{ renamed_cell: "Research topic (SDG 10 Reduced Inequalities)." }] }), /course SDG selection/);
  assert.throws(() => context.validate({ arbitrary_matrix: [{ renamed_cell: "Research topic", _sdgIds: '["SDG10"]' }] }), /course SDG selection/);
  assert.doesNotThrow(() => context.validate({ arbitrary_matrix: [{ renamed_cell: "Research topic. SDG Focus: (4) Quality Education" }] }));
  const selected = context.validate({ arbitrary_matrix: [{ ...contents.arbitrary_matrix[0], _sdgIds: '["SDG4"]' }] });
  assert.equal(selected.contents.arbitrary_matrix[0]._rowId, contents.arbitrary_matrix[0]._rowId);
  assert.match(selected.contents.arbitrary_matrix[0].renamed_cell, /\(4\) Quality Education/);
  assert.throws(() => context.validate({ arbitrary_matrix: [{ _rowId: "row-id", renamed_cell: "Research topic" }] }), /unique stable IDs/);
});

test("citation-created topic IDs satisfy the real document gate and remain stable across plan loops", () => {
  const { buildTopicRequirements } = require("../src/modules/ai/references/plan-topics");
  const schema = structuredClone(structure);
  schema.loops.push({ ...structuredClone(schema.loops[0]), name: "second_plan", semantic: { ...schema.loops[0].semantic, id: "second-plan-id" } });
  const candidate = {
    arbitrary_matrix: [{ ...contents.arbitrary_matrix[0] }, { renamed_cell: "CPU instruction execution" }, { renamed_cell: "CPU instruction execution" }],
    second_plan: [{ renamed_cell: "RAM and storage" }],
  };
  for (const loop of schema.loops) buildTopicRequirements(candidate[loop.name], { topicField: "renamed_cell" });
  const rowIds = Object.values(candidate).flat().map(row => row._rowId);
  assert.equal(new Set(rowIds).size, rowIds.length);
  assert.equal(rowIds[0], contents.arbitrary_matrix[0]._rowId, "preserve the saved UUID");
  const context = createDocumentContext({ structure: schema, contents });
  assert.doesNotThrow(() => context.validate(candidate));
  for (const loop of schema.loops) buildTopicRequirements(candidate[loop.name], { topicField: "renamed_cell" });
  assert.deepEqual(Object.values(candidate).flat().map(row => row._rowId), rowIds, "repeated planning cannot change the binding identity");
  const invalid = structuredClone(candidate);
  invalid.second_plan[0]._rowId = "row_001";
  assert.throws(() => context.validate(invalid), /unique stable IDs/, "the UUID validator is not weakened");
});

test("topic SDG context does not activate unconfirmed, disabled or ambiguous mappings", () => {
  for (const mapping of ["unconfirmed loop", "missing loop confirmation", "unconfirmed field", "missing field confirmation", "disabled", "unknown field", "ambiguous"]) {
    const schema = structuredClone(structure);
    const loop = schema.loops[0];
    if (mapping === "unconfirmed loop") loop.semantic.confirmed = false;
    if (mapping === "missing loop confirmation") delete loop.semantic.confirmed;
    if (mapping === "unconfirmed field") loop.fields[0].semantic.confirmed = false;
    if (mapping === "missing field confirmation") delete loop.fields[0].semantic.confirmed;
    if (mapping === "disabled") loop.topicSdgFieldId = null;
    if (mapping === "unknown field") loop.topicSdgFieldId = "other-id";
    if (mapping === "ambiguous") loop.fields.push({ name: "other", semantic: { id: "other-id", role: "learning_content", confirmed: true } });
    const context = createDocumentContext({ structure: schema, contents });
    assert.ok(context.prompt.includes('"topicFields":[]'), mapping);
    const candidate = { arbitrary_matrix: [{ _rowId: "unmanaged-row", renamed_cell: "SDG 10", _sdgIds: '["SDG10"]' }] };
    assert.deepEqual(context.validate(candidate).contents.arbitrary_matrix, candidate.arbitrary_matrix, mapping);
  }
});

test("an explicit confirmed topic field ID disambiguates renamed columns", () => {
  const schema = structuredClone(structure);
  schema.loops[0].topicSdgFieldId = "topic-id";
  schema.loops[0].fields.push({ name: "other", semantic: { id: "other-id", role: "learning_content", confirmed: true } });
  const context = createDocumentContext({ structure: schema, contents });
  assert.ok(context.prompt.includes('"topicFields":[{"sectionId":"plan-id","key":"arbitrary_matrix","field":"renamed_cell"}]'));
  assert.throws(() => context.validate({ arbitrary_matrix: [{ renamed_cell: "SDG 10" }] }), /course SDG selection/);
  assert.doesNotThrow(() => context.validate({ arbitrary_matrix: [{ renamed_cell: "Research", other: "SDG 10" }] }));
});

test("proposals fingerprint every section read by context tools", () => {
  const { createProposal, computeHash } = require("../src/modules/ai/generation/proposal-service");
  const proposal = createProposal({ baselineContents: contents, template: structure, groups: [{
    targetSection: "arbitrary_matrix", operation: "REFINE", changes: {},
    metadata: { contextReadKeys: ["renamed_information", "_courseSdgIds", "arbitrary_matrix"] },
  }] });
  const hashes = proposal.groups[0].baseline.dependencyHashes;
  assert.equal(hashes.renamed_information, computeHash(contents.renamed_information));
  assert.equal(hashes._courseSdgIds, computeHash(contents._courseSdgIds));
  assert.ok(!Object.hasOwn(hashes, "arbitrary_matrix"));
});

test("authorized generation repairs an out-of-scope goal without widening its text target", async () => {
  const { runAuthorizedUpdate } = require("../src/modules/ai/generation/update-run");
  const mappedStructure = structuredClone(structure);
  const validContents = structuredClone(contents);
  validContents.arbitrary_matrix[0]._rowId = "bbf4ae7e-58ba-43e9-acd8-8c4cfac33b69";
  mappedStructure.loops[0].semantic.confirmed = true;
  mappedStructure.loops[0].fields[0].semantic.confirmed = true;
  let calls = 0;
  const result = await runAuthorizedUpdate({ instruction: "Revise the first topic, preserving everything else.", includeKeys: ["arbitrary_matrix"], currentContents: validContents, structure: mappedStructure, deps: {
    callModel: async args => {
      calls++;
      if (calls === 1) return { clarification: null, plans: [{ sectionId: "plan-id", action: "REFINE", ranges: [], cells: [{ rowNumber: 1, field: "renamed_cell" }], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 }] };
      if (calls === 2) return { approved: true, clarification: null };
      assert.ok(args.tools.readSyllabusSection);
      assert.ok(args.syllabusPrompt.includes('"id":"SDG4"'));
      if (calls === 4) assert.ok(args.syllabusPrompt.includes("course SDG selection"));
      return { clarification: null, edits: [{ nodeId: "node_0_renamed_cell_text_0", findText: "Current unsaved topic", replaceText: calls === 3 ? "Research (SDG 10 Reduced Inequalities)" : "Research. SDG Focus: (4) Quality Education" }] };
    },
  } });
  assert.equal(calls, 4);
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0].authorization.ranges.length, 1);
  assert.ok(!JSON.stringify(result.groups[0].changes).includes("SDG 10"));
});

test("context loading merges partial editor changes with saved sections and authoritative selections", async () => {
  const { prisma } = require("../src/shared/lib/db");
  const { getSyllabusContext } = require("../src/modules/ai/generation/generation-context");
  const original = prisma.syllabus.findUnique;
  const saved = structuredClone(contents);
  saved.arbitrary_matrix[0]._rowId = "bbf4ae7e-58ba-43e9-acd8-8c4cfac33b69";
  prisma.syllabus.findUnique = async () => ({
    status: "DRAFT", courses: { title: "Research" }, contents: saved,
    template: { structure }, choiceSelections: { _courseSdgs: ["SDG4", "SDG16"] },
    selectedProgramOutcomes: [],
  });
  try {
    const context = await getSyllabusContext("context-test", { contents: { renamed_information: "Latest editor description", _courseSdgIds: '["SDG10"]' } });
    assert.equal(context.contents.renamed_information, "Latest editor description");
    assert.equal(context.effectiveCourseDescription, "Latest editor description");
    assert.deepEqual(context.contents.arbitrary_matrix, saved.arbitrary_matrix);
    assert.equal(context.contents._courseSdgIds, '["SDG4","SDG16"]');
  } finally {
    prisma.syllabus.findUnique = original;
  }
});

test("shared context supplies renamed curriculum and partial blocks without inventing dates or row identities", async () => {
  const schema = { variables: [
    { name: "scope_text", binding: "course_description" },
    { name: "co_text", semantic: { role: "course_outcomes", confirmed: true } },
    { name: "tasks_text", semantic: { role: "course_requirements", confirmed: true } },
  ], loops: [{ name: "renamed_plan", semantic: { id: "plan", role: "learning_plan", confirmed: true }, fields: [
    { name: "when", semantic: { role: "week_range", confirmed: true } },
    { name: "subject", semantic: { role: "learning_content", confirmed: true } },
    { name: "readings", semantic: { role: "references", confirmed: true } },
  ] }] };
  const source = { scope_text: "Current computing scope", co_text: "CO1: Explain computing systems.", tasks_text: "Recorded portfolio presentation",
    renamed_plan: [{ when: "Weeks 5-6", subject: "CPU and RAM", task: "Recorded portfolio presentation", readings: "Provisional citations" },
      { when: "Unscheduled", subject: "Networking" }, { when: "CARE Week", subject: "CARE Week" }] };
  const original = structuredClone(source);
  const context = createDocumentContext({ contents: source, structure: schema, course: { description: "Stale course description" } });
  const data = JSON.parse(context.prompt.split("\n")[3]);
  assert.equal(data.course.description, source.scope_text);
  assert.equal(data.curriculumSections.co_text, source.co_text);
  assert.equal(data.curriculumSections.tasks_text, source.tasks_text);
  assert.deepEqual(data.scheduledBlocks[0].blocks.map(block => [block.startWeek, block.endWeek]), [[5, 6], [null, null], [null, null]]);
  assert.ok(data.scheduledBlocks[0].blocks.every(block => block.rowId === null));
  assert.equal(data.scheduledBlocks[0].blocks[0].content.task, source.tasks_text);
  assert.equal(data.scheduledBlocks[0].blocks[0].content.readings, undefined);
  assert.equal(data.scheduledBlocks[0].issues.length, 3);
  assert.deepEqual(source, original);
  assert.equal(createDocumentContext({ contents: source, structure: schema }).prompt, context.prompt);
  assert.ok(["scope_text", "co_text", "tasks_text", "renamed_plan"].every(key => context.readKeys.has(key)));
  assert.deepEqual((await context.tools.readSyllabusSection.execute({ sectionId: "plan" })).content, original.renamed_plan);
});

test("multi-section operations read earlier validated changes and preserve planning dependencies and original targets", async () => {
  const { runOperationUpdate } = require("../src/modules/ai/generation/operation-run");
  const { applyGroupToContents } = require("../src/modules/ai/generation/delta-merger");
  const proposalService = require("../src/modules/ai/generation/proposal-service");
  const schema = { variables: [
    { name: "outcomes", semantic: { id: "co", role: "course_outcomes", confirmed: true } },
    { name: "outline", semantic: { id: "outline", role: "course_outline", confirmed: true } },
    { name: "unselected", semantic: { id: "other", role: "generic", confirmed: true } },
  ], loops: [] };
  const source = { outcomes: "CO1: Analyze systems.", outline: "Old summary.", unselected: "Preserve this exact text." };
  const original = structuredClone(source);
  let generated = 0;
  const result = await runOperationUpdate({ instruction: "Revise the selected outcomes and align their outline.", keys: ["outcomes", "outline"], currentContents: source, structure: schema, course: {},
    callModel: async args => {
      if (args.systemPrompt.startsWith("Resolve an instructor")) {
        await args.tools.readSyllabusSection.execute({ sectionId: "other" });
        const { catalogue } = JSON.parse(args.syllabusPrompt);
        return { outcome: "plan", message: null, citationRequest: require("../src/modules/ai/references/citation-policy").defaultCitationRequest(),
          operations: catalogue.map(section => ({ kind: "replace_text", targetId: section.id, selectionIds: [], anchorId: null, position: "end", findText: null, mark: null, listType: null, count: 1, instruction: "Revise only this selected text." })) };
      }
      if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
      const { tasks } = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]);
      generated++;
      if (generated === 2) {
        assert.equal((await args.tools.readSyllabusSection.execute({ sectionId: "co" })).content, "CO1: Evaluate systems.");
        assert.ok(args.syllabusPrompt.includes('"outcomes":"CO1: Evaluate systems."'));
        assert.equal((await args.tools.readSyllabusSection.execute({ sectionId: "other" })).content, original.unselected);
      }
      return { values: [{ operationId: tasks[0].operation.id, value: generated === 1 ? "CO1: Evaluate systems." : "Evaluate computing systems." }] };
    } });
  assert.equal(generated, 2);
  assert.deepEqual(source, original);
  assert.deepEqual(result.groups.map(group => group.targetSection), ["outcomes", "outline"]);
  assert.ok(result.groups.every(group => group.metadata.contextReadKeys.includes("unselected")), "planning-only reads must survive into every group");
  const proposal = proposalService.createProposal({ baselineContents: source, template: schema, groups: result.groups });
  assert.equal(proposal.groups[1].baseline.dependencyHashes.outcomes, proposalService.computeHash(original.outcomes));
  assert.equal(proposal.groups[1].baseline.targetHash, proposalService.computeHash(original.outline));
  let candidate = source;
  for (const group of result.groups) candidate = applyGroupToContents({ contents: candidate, group, structure: schema }).updatedContents;
  assert.equal(candidate.outcomes, "CO1: Evaluate systems.");
  assert.equal(candidate.outline, "Evaluate computing systems.");
  assert.equal(candidate.unselected, original.unselected);
});

test("incomplete topic cells retain their outcomes and tasks in read-only scheduled context", () => {
  const { buildScheduledBlocks } = require("../src/modules/ai/generation/scheduled-blocks");
  const schema = { loops: [{ name: "plan", semantic: { role: "learning_plan", confirmed: true }, fields: [
    { name: "weeks", binding: "week_range" }, { name: "topic", binding: "learning_content" }, { name: "sources", binding: "references" },
  ] }] };
  const source = { plan: [{ weeks: "Weeks 7-8", topic: "", outcome: "CO2", assessment: "Recorded presentation", sources: "Old sources", referenceReview: { source: "Old review" } },
    { weeks: "Weeks 8-9", topic: "Research" }] };
  const before = structuredClone(source);
  const [schedule] = buildScheduledBlocks(source, schema, { strict: false });
  assert.equal(schedule.blocks.length, 2);
  assert.equal(schedule.blocks[0].content.assessment, "Recorded presentation");
  assert.equal(schedule.blocks[0].content.outcome, "CO2");
  assert.equal(schedule.blocks[0].rowId, null);
  assert.equal(schedule.blocks[0].content.sources, undefined);
  assert.equal(schedule.blocks[0].content.referenceReview, undefined);
  assert.deepEqual(schedule.issues.map(issue => issue.reason), ["noncontiguous_range", "noncontiguous_range"]);
  assert.deepEqual(source, before);
});

test("legacy authorized section batches also read earlier validated changes through the shared snapshot", async () => {
  const { runAuthorizedUpdate } = require("../src/modules/ai/generation/update-run");
  const schema = { variables: [
    { name: "outcomes", semantic: { id: "co", role: "course_outcomes", confirmed: true } },
    { name: "notes", semantic: { id: "notes", role: "generic", confirmed: true } },
  ], loops: [] };
  const source = { outcomes: "Analyze systems.", notes: "Old task." };
  let generated = 0;
  const result = await runAuthorizedUpdate({ operationVersion: 2, instruction: "Revise the selected statements.", includeKeys: ["outcomes", "notes"], currentContents: source, structure: schema,
    deps: { callModel: async args => {
      if (args.systemPrompt.startsWith("Resolve requested changes")) return { clarification: null, plans: ["outcomes", "notes"].map(key => ({ sectionId: key, action: "REFINE",
        ranges: [{ nodeId: contentNodes(source[key])[0].id, findText: source[key] }], cells: [], rowIndex: null, field: null, tableTarget: null, minimumAdditions: 1 })) };
      if (args.systemPrompt.startsWith("Verify that an instructor")) return { approved: true, clarification: null };
      generated++;
      const key = generated === 1 ? "outcomes" : "notes";
      if (generated === 2) {
        assert.equal((await args.tools.readSyllabusSection.execute({ sectionId: "co" })).content, "Evaluate systems.");
        assert.ok(args.syllabusPrompt.includes('"outcomes":"Evaluate systems."'));
      }
      return { clarification: null, edits: [{ nodeId: contentNodes(source[key])[0].id, findText: source[key], replaceText: generated === 1 ? "Evaluate systems." : "Evaluate a computing system." }] };
    } } });
  assert.equal(generated, 2);
  assert.ok(result.groups[1].metadata.contextReadKeys.includes("outcomes"));
  assert.deepEqual(source, { outcomes: "Analyze systems.", notes: "Old task." });
});
