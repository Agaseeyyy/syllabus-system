/* Phase 5 live gate: analyze with validator + re-ask, then compile to /tmp. */
require("dotenv").config({ path: __dirname + "/../.env" });

const path = require("node:path");
const B = "/home/agaseeyyy/Documents/projects/personal/syllabus-system/.qoder/worktrees/spike-milestone-a/backend/src/modules/templates";
const { extractSemanticStructure } = require(B + "/docx/semantic-extractor");
const { analyzeTemplateStructure } = require(B + "/analysis/structure-classifier");
const { compileTemplateDocument } = require(B + "/builder/template-compiler");

(async () => {
  const fixture = process.argv[2] || path.join(__dirname, "../tests/fixtures/it4113.docx");
  const semantic = await extractSemanticStructure(fixture, { includeFullText: true });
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
  console.log("GATE OK");
})().catch((err) => {
  console.error("GATE FAIL:", err.message);
  process.exit(1);
});
