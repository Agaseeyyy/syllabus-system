const test = require("node:test");
const assert = require("node:assert/strict");

test("editorial context cannot be rejected merely because its labels differ from the course", async () => {
  const aiPath = require.resolve("ai");
  const original = require.cache[aiPath];
  const actual = require("ai");
  let output = { requestKind: "editorial", verdict: "off_subject", reason: "Different label" };
  let lastPrompt = "";
  require.cache[aiPath] = { ...require.cache[aiPath], exports: { ...actual, generateText: async args => {
    assert.equal(args.maxOutputTokens, 400);
    assert.equal(args.maxRetries, 0);
    lastPrompt = args.prompt;
    return { text: JSON.stringify(output) };
  } } };
  const relevancePath = require.resolve("../src/modules/ai/guard/prompt-relevance");
  const cachedRelevance = require.cache[relevancePath];
  delete require.cache[relevancePath];
  try {
    const { classifyPromptRelevance } = require(relevancePath);
    const course = { title: "Any course", description: "Computing foundations" };
    const editorial = await classifyPromptRelevance({ instruction: "Rephrase the second repeated label.", course, selectedContent: { arbitrary: "Repeated label. Repeated label." } });
    assert.equal(editorial.verdict, "relevant");
    output = { requestKind: "subject_content", verdict: "off_subject", reason: "Introduces clinical diagnosis" };
    assert.equal((await classifyPromptRelevance({ instruction: "Add clinical diagnosis topics.", course, selectedContent: { arbitrary: "Computing foundations" } })).verdict, "off_subject");
    output = { requestKind: "unreadable", verdict: "not_valid", reason: "Unreadable" };
    assert.equal((await classifyPromptRelevance({ instruction: "qzxzxzx", course, selectedContent: { arbitrary: "Computing foundations" } })).verdict, "not_valid");
    await classifyPromptRelevance({ instruction: "Add a row about networking.", course, existingTopics: ["Networking overview"] });
    assert.match(lastPrompt, /Existing syllabus topics \(data\): Networking overview/);
  } finally {
    if (original) require.cache[aiPath] = original;
    else delete require.cache[aiPath];
    if (cachedRelevance) require.cache[relevancePath] = cachedRelevance;
    else delete require.cache[relevancePath];
  }
});
