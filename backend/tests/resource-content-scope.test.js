const test = require("node:test");
const assert = require("node:assert/strict");
const { getSystemPrompt } = require("../src/modules/ai/llm/prompts");
const { isReferenceLikeEntry, repairReferencesFromCatalog } = require("../src/modules/ai/references");
const { clearUnverifiableReferencesOnOutage } = require("../src/modules/ai/generation/reference-postprocess");
const { classifyKeysToChunks } = require("../src/modules/ai/generation/chunk-planner");

test("separate resource fields have distinct prompt and catalog scopes regardless of names", () => {
  const variables = ["tools", "references", "mixed"].map((resourceContent, index) => ({
    name: `opaque_${index}`, resourceContent, binding: "references", locked: false,
    semantic: { id: `id-${index}`, role: "references", confirmed: true },
    exampleContent: "Long example text does not identify whether this field owns tools or books.",
  }));
  assert.deepEqual(variables.map(isReferenceLikeEntry), [false, true, true]);
  assert.deepEqual(classifyKeysToChunks(variables.map(v => v.name), { variables, loops: [] }), [
    { name: "metadata", keys: ["opaque_0"] }, { name: "references", keys: ["opaque_1", "opaque_2"] },
  ]);
  const prompt = getSystemPrompt({ structure: { variables, loops: [] }, curriculumContext: { weeks: 18, yearLevel: 1, programs: [] },
    selectedPO: [], jsonShapeGuide: "{}", currentYear: 2026 });
  assert.ok(prompt.includes('"opaque_0": This field owns instructional tools ONLY'));
  assert.ok(prompt.includes('"opaque_1": This field owns bibliography entries ONLY'));
  assert.ok(prompt.includes('"opaque_2": Build this section as semantic HTML'));
});

test("bibliography examples do not exempt unverified books from outage handling", () => {
  const entries = ["references", "mixed", "tools"].map((resourceContent, index) => ({ name: `entry_${index}`, resourceContent,
    isReferenceLike: resourceContent !== "tools", exampleContent: "A sufficiently long source example with authored institutional entries." }));
  const result = { entry_0: "Ungrounded book", entry_1: "Institutional tools", entry_2: "Compiler" };
  clearUnverifiableReferencesOnOutage(entries, result, { toolTexts: [], logLabel: "test" });
  assert.equal(result.entry_0, "");
  assert.equal(result.entry_1, "Institutional tools");
  assert.equal(result.entry_2, "Compiler");
});

test("bibliography-only repair drops tool groups while preserving grounded HTML citations", async () => {
  const citations = Array.from({ length: 15 }, (_, index) => `Author ${index}. 2025. Computing Fundamentals Volume ${index}. Publisher. https://library.local/biblionumber=${1000 + index}`);
  const toolTexts = [citations.map((citation, index) => `${index + 1}. Title: Computing Fundamentals Volume ${index} | Year: 2025 | Citation: ${citation} | SOURCE: KOHA_CSPC_LIBRARY | URL: https://library.local/biblionumber=${1000 + index} | RefId: K${1000 + index}`).join("\n")];
  const result = { opaque: `<h4>Tools</h4><ul><li>VS Code</li></ul><h4>References</h4><ul>${citations.map(line => `<li>${line}</li>`).join("")}</ul>` };
  await repairReferencesFromCatalog({ keys: ["opaque"] }, result, toolTexts, [], null, null,
    new Map([["opaque", { resourceContent: "references", exampleContent: "Source examples can be long and still contain bibliography entries only." }]]));
  assert.ok(!result.opaque.includes("VS Code"));
  assert.ok(!result.opaque.includes("<h4>Tools"));
  assert.ok(!result.opaque.includes("<h4>References"));
  assert.equal((result.opaque.match(/biblionumber=/g) ?? []).length, 15);
});
