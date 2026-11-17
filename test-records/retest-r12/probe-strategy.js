"use strict";
// Probe the request-strategy classifier without generating. Finds an
// instruction that reaches regenerate_sections/regenerate_full (the planner)
// while still carrying an explicit reference count.
const path = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
const fs = require("fs");
for (const line of fs.readFileSync(path + "/.env", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
}
const { resolveRequestStrategy } = require(path + "/src/modules/ai/generation/request-strategy");
const { generateOnce } = require(path + "/src/modules/ai/llm/llm-call");
const { syncEnvFromDb } = require(path + "/src/modules/admin/ai-config.service");
const draft = require("/tmp/opencode/retest-r12/draft.json");
const BOOK = "cmu1j0cma018b9g8k0cl0vf4b";

const INSTRUCTIONS = [
  "Regenerate the whole syllabus and add one additional reference from the selected books.",
  "Regenerate the Learning Plan and Suggested Additional References, and add one additional reference from the selected books.",
  "Rewrite the Learning Plan and add one additional reference from the selected books.",
  "Add one additional reference from the selected books to the syllabus and regenerate all sections.",
  "Regenerate the Suggested Additional References and add one additional reference from the selected books.",
  "Add one additional reference from the selected books to the Suggested Additional References.",
];
const RUNS = Number(process.argv[2] || 2);

(async () => {
  await syncEnvFromDb();
  for (const instruction of INSTRUCTIONS) {
    console.log(`\n=== ${JSON.stringify(instruction)} ===`);
    for (let run = 1; run <= RUNS; run++) {
      let s, error = null;
      try {
        s = await resolveRequestStrategy({ instruction, mode: "full", targetSection: undefined, includeKeys: undefined,
          currentContents: draft.contents, structure: draft.template.structure, course: draft.courses,
          callModel: generateOnce, selectedBookIds: [BOOK], exclusiveBooks: true });
      } catch (e) { error = e.message; }
      console.log(`  run ${run}: error=${error ?? "none"} ${JSON.stringify(s ? {
        strategy: s.strategy, coverage: s.coverage, includeKeys: s.includeKeys,
        sectionKeys: s.sectionKeys, scopeKeys: s.scopeKeys, referenceAction: s.referenceAction,
        referenceActions: s.referenceActions, requiresClarification: s.requiresClarification,
      } : null)}`);
    }
  }
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
