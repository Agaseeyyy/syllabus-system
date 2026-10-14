const test = require("node:test");
const assert = require("node:assert/strict");

test("reference insertion searches the requested topic and rejects unverified substitutions", async context => {
  const references = require("../src/modules/ai/references");
  const queries = [];
  const citation = "Author, A. (2024). Graph algorithms. Publisher.";
  context.mock.method(references, "createLookupBookTool", () => ({ description: "Fixture lookup", execute: async ({ query }) => { queries.push(query); return "verified evidence"; } }));
  context.mock.method(references, "parseCatalogEntries", response => {
    assert.deepEqual(response, ["verified evidence"]);
    return [{ citation }];
  });
  const modulePath = require.resolve("../src/modules/ai/generation/operation-run");
  const savedModule = require.cache[modulePath];
  delete require.cache[modulePath];
  context.after(() => { if (savedModule) require.cache[modulePath] = savedModule; else delete require.cache[modulePath]; });
  const { runOperationUpdate } = require(modulePath);
  const { applyOperationGroup } = require("../src/modules/ai/generation/operation-executor");
  const definition = { name: "unusual_key", semantic: { id: "reference-id", role: "references", confirmed: true } };
  const structure = { variables: [definition], loops: [] };
  const original = "<p>Original source.</p><h4>Tools</h4><ul><li>Keep this tool.</li></ul>";
  let fabricated = false;
  const params = { instruction: "Add a verified graph algorithms reference. Preserve existing sources and Tools.", keys: [definition.name], currentContents: { [definition.name]: original }, structure, course: { title: "Any computing course" }, curriculumContext: {}, callModel: async args => {
    if (args.systemPrompt.startsWith("Resolve an instructor")) {
      const block = JSON.parse(args.syllabusPrompt).catalogue[0].targets.find(target => target.kind === "block");
      return { outcome: "plan", message: null, operations: [{ kind: "insert_text", targetId: block.id, selectionIds: [], anchorId: null, position: "after", findText: null, mark: null, listType: null, count: 1, instruction: "Add the requested graph algorithms citation." }] };
    }
    if (args.systemPrompt.startsWith("Independently verify")) return { approved: true, reason: "valid", message: null };
    await args.tools.lookupBook.execute({ query: "graph algorithms" });
    const operationId = JSON.parse(args.syllabusPrompt.split("\n\nSHARED SYLLABUS CONTEXT")[0]).tasks[0].operation.id;
    return { values: [{ operationId, value: fabricated ? "Invented citation." : citation }] };
  } };
  const result = await runOperationUpdate(params);
  const group = result.groups[0];
  assert.deepEqual(queries, ["graph algorithms"], "the model selects the requested topic; no course-title-only prefetch");
  assert.equal(applyOperationGroup(original, group.authorization, group.changes, structure), "<p>Original source.</p><p>" + citation + "</p><h4>Tools</h4><ul><li>Keep this tool.</li></ul>");
  fabricated = true;
  await assert.rejects(runOperationUpdate(params), /match server-verified catalog citations/);
});
