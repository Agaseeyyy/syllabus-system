/* Phase 5 live gate: analyze with validator + re-ask, then compile to /tmp.
   Model config comes from the dev-DB ai_config row — the same source the
   running app uses (ai-config.service.syncEnvFromDb). Never pin or substitute
   a model here: model choice and its cost belong to the user's admin config. */
require("dotenv").config({ path: __dirname + "/../.env" });

const path = require("node:path");
const B = "/home/agaseeyyy/Documents/projects/personal/syllabus-system/.qoder/worktrees/spike-milestone-a/backend/src/modules/templates";
const { extractSemanticStructure } = require(B + "/docx/semantic-extractor");
const { analyzeTemplateStructure } = require(B + "/analysis/structure-classifier");
const { compileTemplateDocument } = require(B + "/builder/template-compiler");
const { prisma } = require("../src/shared/lib/db");

(async () => {
  const cfg = (
    await prisma.$queryRawUnsafe(
      "SELECT provider, model, \"baseUrl\", \"apiKey\" FROM ai_config WHERE id='default'",
    )
  )[0];
  if (!cfg?.model) throw new Error("ai_config row has no model — set it in admin settings first");
  process.env.LLM_PROVIDER = cfg.provider ?? "";
  process.env.LLM_MODEL = cfg.model;
  process.env.CUSTOM_BASE_URL = cfg.baseUrl ?? "";
  if (cfg.apiKey) process.env.LLM_API_KEY = cfg.apiKey;
  console.log(`gate model: ${cfg.provider}/${cfg.model} @ ${cfg.baseUrl}`);

  const fixture = process.argv[2] || path.join(__dirname, "../tests/fixtures/it4113.docx");
  const semantic = await extractSemanticStructure(fixture, { includeFullText: true });

  // Gate fail criterion #3: zero name-pattern binding fallbacks may fire.
  let fallbacks = 0;
  const origWarn = console.warn;
  console.warn = (...args) => {
    if (String(args[0] ?? "").includes("[templates.binding]")) fallbacks += 1;
    origWarn(...args);
  };

  const t0 = Date.now();
  const classification = await analyzeTemplateStructure(semantic);
  console.log("classify ms:", Date.now() - t0);
  const vars = classification.variables ?? [];
  const loops = classification.loops ?? [];
  const bound = (arr) => arr.filter((x) => x.binding && x.binding !== "user_input").length;
  console.log(`vars ${vars.length} (role-bound ${bound(vars)}, user_input ${vars.filter((v) => v.binding === "user_input").length})`);
  console.log(`loops ${loops.length} (role-bound ${bound(loops)})`);
  const noBindingOpen = vars.filter((v) => !v.binding && !v.locked);
  console.log("open vars without binding:", noBindingOpen.length);
  const out = "/tmp/gate-p5-" + path.basename(fixture, ".docx") + ".docx";
  await compileTemplateDocument(fixture, out, classification);
  console.log("compiled:", out);
  console.log("binding fallback logs:", fallbacks);
  if (fallbacks > 0) {
    console.log("GATE FAIL: a name-pattern binding fallback fired");
    process.exit(1);
  }
  console.log("GATE OK");
})().catch((err) => {
  console.error("GATE FAIL:", err.message);
  process.exit(1);
});
