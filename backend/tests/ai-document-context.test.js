const test = require("node:test");
const assert = require("node:assert/strict");
const { createDocumentContext } = require("../src/modules/ai/generation/document-context");
const { contentNodes } = require("../src/modules/ai/generation/content-edit");

const structure = {
  variables: [{ name: "renamed_information", binding: "course_description", semantic: { id: "description-id", role: "generic" } }],
  loops: [{ name: "arbitrary_matrix", label: "Completely different heading", semantic: { id: "plan-id", role: "learning_plan" }, fields: [{ name: "renamed_cell", semantic: { id: "topic-id", role: "learning_content" } }] }],
};
const contents = { _courseSdgIds: '["SDG4","SDG16"]', renamed_information: "Current unsaved description", arbitrary_matrix: [{ _rowId: "row-id", _sdgIds: "[]", renamed_cell: "Current unsaved topic" }] };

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
      return { outcome: "plan", message: null, operations: [{ kind: "replace_text", targetId: cell.id, selectionIds: [], anchorId: null, position: "end", findText: "Old task.", mark: null, listType: null, count: 1, instruction: "Use Observable task." }] };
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
      return { outcome: "plan", message: null, operations: [{ kind: "insert_text", targetId: block.id, selectionIds: [], anchorId: null, position: "after", findText: null, mark: null, listType: null, count: 1, instruction: "Append a paragraph: Added." }] };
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
  const first = await read({ sectionId: "plan-id", rowId: "row-id" });
  assert.equal(first.content.renamed_cell, "Current unsaved topic");
  first.content.renamed_cell = "Mutated tool response";
  assert.equal((await read({ sectionId: "plan-id", rowId: "row-id" })).content.renamed_cell, "Current unsaved topic");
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
  assert.doesNotThrow(() => context.validate({ arbitrary_matrix: [{ renamed_cell: "Research topic. SDG Focus: (4) Quality Education" }] }));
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
