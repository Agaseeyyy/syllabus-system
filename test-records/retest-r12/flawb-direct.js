"use strict";
// Flaw B: call the citation-request extractor N times per instruction with the
// same model seam the service uses. This isolates the temperature:0 model call
// that decides countMode/requestedCount/allowedSourceTags.
const path = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
const fs = require("fs");
for (const line of fs.readFileSync(path + "/.env", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
}
const { resolveCitationRequest } = require(path + "/src/modules/ai/references/citation-policy");
const { generateOnce } = require(path + "/src/modules/ai/llm/llm-call");
const { syncEnvFromDb } = require(path + "/src/modules/admin/ai-config.service");

const INSTRUCTIONS = [
  "Add the selected books to Weeks 5-6 of the Learning Plan.",
  "Add the selected book and one additional reference to Week 4 of the Learning Plan.",
  "Add the selected books to Week 4 of the Learning Plan.",
];
const N = Number(process.argv[2] || 5);

(async () => {
  // The server loads the DB ai_config into env at startup; replicate that here.
  await syncEnvFromDb();
  console.log("model:", process.env.LLM_MODEL, "| base:", process.env.CUSTOM_BASE_URL, "| key set:", Boolean(process.env.LLM_API_KEY));
  const out = [];
  for (const instruction of INSTRUCTIONS) {
    console.log(`\n=== ${JSON.stringify(instruction)} ===`);
    for (let run = 1; run <= N; run++) {
      const startedAt = new Date().toISOString();
      let parsed, error = null;
      try {
        parsed = await resolveCitationRequest(instruction, generateOnce);
      } catch (e) {
        error = e.message;
      }
      const rec = {
        instruction, run, startedAt, endedAt: new Date().toISOString(), error,
        parsed: parsed ? {
          countMode: parsed.countMode, requestedCount: parsed.requestedCount,
          allowedSourceTags: parsed.allowedSourceTags, yearFloor: parsed.yearFloor,
          excludedBookIds: parsed.excludedBookIds, excludedTitles: parsed.excludedTitles,
          generalReadingTitles: parsed.generalReadingTitles,
        } : null,
      };
      out.push(rec);
      console.log(`  run ${run}: error=${error ?? "none"} parsed=${JSON.stringify(rec.parsed)}`);
      fs.appendFileSync("/tmp/opencode/retest-r12/flawb-direct.jsonl", JSON.stringify(rec) + "\n");
    }
  }
  fs.writeFileSync("/tmp/opencode/retest-r12/flawb-direct.json", JSON.stringify(out, null, 1));
  console.log("\nDONE");
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
