"use strict";
// Live provider acceptance probe for the exact production option shape.
// Logs only response_format (no URLs, keys or prompts) to the artifact.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const path = require("node:path");
const clientPath = require.resolve("../../backend/src/shared/lib/llm-client");
const llmCallPath = require.resolve("../../backend/src/modules/ai/llm/llm-call");
const realClient = require(clientPath);
const saved = require.cache[clientPath];
const captured = [];
require.cache[clientPath] = { id: clientPath, filename: clientPath, loaded: true,
  exports: { ...realClient, getVercelModel: options => {
    captured.push({ response_format: options?.extraBody?.response_format, reasoning_effort: options?.extraBody?.reasoning_effort });
    return realClient.getVercelModel(options);
  } } };
delete require.cache[llmCallPath];
const { generateOnce } = require(llmCallPath);
const { evaluateTopicEvidence } = require("../../backend/src/modules/ai/references/evaluate-topic-evidence");

(async () => {
  // The backend seeds LLM_* env from aiConfig at startup; mirror that here.
  await require("../../backend/src/modules/admin/ai-config.service").syncEnvFromDb();
  const evidence = "This chapter explains how processors and memory work together on the motherboard, including CPU scheduling and storage devices.";
  const cases = [{ topic: "Computer Hardware; Processor, memory and motherboard; Storage devices", evidence, evidenceBasis: "catalog_contents" }];
  let rawKeys = null;
  let rawReason = null;
  const results = await evaluateTopicEvidence(cases, async options => {
    const output = await generateOnce(options);
    rawKeys = Object.keys(output.decisions[0] ?? {});
    rawReason = { verdict: output.decisions[0]?.verdict, relation: output.decisions[0]?.coverageRelation };
    return output;
  }, { termGate: false, scope: "week" });
  const artifact = {
    at: new Date().toISOString(),
    requestShape: captured.map(entry => ({ response_format: entry.response_format, reasoning_effort: entry.reasoning_effort })),
    providerDecisionKeys: rawKeys, providerDecisionSummary: rawReason,
    evaluatorResults: results,
    masked: true,
  };
  fs.writeFileSync(path.join(__dirname, "structured-probe.json"), JSON.stringify(artifact, null, 2) + "\n");
  console.log(JSON.stringify({ calls: captured.length, format: captured[0]?.response_format?.type,
    strict: captured[0]?.response_format?.json_schema?.strict, keys: rawKeys, results: results.map(r => r.verdict) }));
})().catch(e => { console.error(e.stack); process.exit(1); }).finally(() => {
  if (saved) require.cache[clientPath] = saved; else delete require.cache[clientPath];
});
