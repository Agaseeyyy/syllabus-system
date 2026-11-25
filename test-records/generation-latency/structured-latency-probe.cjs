"use strict";
// Read-only latency probe: ONE assessor call with provider json_schema and ONE
// without, identical case. No drafts, no DB writes, no config changes.
require("dotenv").config({ path: "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/.env" });
const fs = require("node:fs");
const path = require("node:path");
const { generateOnce } = require("../../backend/src/modules/ai/llm/llm-call");
const { evaluateTopicEvidence } = require("../../backend/src/modules/ai/references/evaluate-topic-evidence");

const ROOT = __dirname;
const evidence = "This chapter explains how processors and memory work together on the motherboard, including CPU scheduling and storage devices.";
const cases = [{ topic: "Computer Hardware; Processor, memory and motherboard; Storage devices", evidence, evidenceBasis: "catalog_contents" }];

(async () => {
  await require("../../backend/src/modules/admin/ai-config.service").syncEnvFromDb();
  const runs = [];
  for (const structuredOutput of [true, false]) {
    const ttfbs = [];
    const usages = [];
    const origWarn = console.warn;
    console.warn = (...args) => {
      const m = String(args[0] ?? "").match(/^\[llm-client\] ttfb=(\d+)ms$/);
      if (m) ttfbs.push(Number(m[1]));
      else origWarn(...args);
    };
    const t0 = Date.now();
    let verdicts = [];
    try {
      verdicts = await evaluateTopicEvidence(cases, async options => generateOnce({
        ...options,
        usageCollector: usages,
        schemaOptions: { ...options.schemaOptions, structuredOutput },
      }), { termGate: false, scope: "week" }).then(r => r.map(x => x.verdict));
    } finally { console.warn = origWarn; }
    const totalMs = Date.now() - t0;
    runs.push({ structuredOutput, ttfbMs: ttfbs, totalMs, usage: usages.map(u => ({
      promptTokens: u?.inputTokens ?? u?.promptTokens ?? null,
      completionTokens: u?.outputTokens ?? u?.completionTokens ?? null,
      totalTokens: u?.totalTokens ?? null,
    })), verdicts });
  }
  const artifact = { at: new Date().toISOString(), masked: true, note: "same case, ON then OFF; single call each; no URLs/keys/prompts stored", runs };
  fs.writeFileSync(path.join(ROOT, "structured-latency.json"), JSON.stringify(artifact, null, 2) + "\n");
  console.log(JSON.stringify(artifact.runs));
})().catch(e => { console.error(e.stack); process.exit(1); });
