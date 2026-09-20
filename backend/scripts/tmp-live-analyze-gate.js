/* Phase 5 live gate: analyze with validator + re-ask, then compile to /tmp. */
require("dotenv").config({ path: __dirname + "/../.env" });

const path = require("node:path");
const { generateText } = require("ai");
const B = "/home/agaseeyyy/Documents/projects/personal/syllabus-system/.qoder/worktrees/spike-milestone-a/backend/src/modules/templates";
const { extractSemanticStructure } = require(B + "/docx/semantic-extractor");
const { analyzeTemplateStructure } = require(B + "/analysis/structure-classifier");
const { compileTemplateDocument } = require(B + "/builder/template-compiler");

(async () => {
  const fixture = process.argv[2] || path.join(__dirname, "../tests/fixtures/it4113.docx");
  const semantic = await extractSemanticStructure(fixture, { includeFullText: true });

  // Gate fail criterion #3: zero name-pattern binding fallbacks may fire.
  let fallbacks = 0;
  const origWarn = console.warn;
  console.warn = (...args) => {
    if (String(args[0] ?? "").includes("[templates.binding]")) fallbacks += 1;
    origWarn(...args);
  };

  // :free relay routes reject the thinking parameter that llm-client's
  // inject-fetch stamps onto every chat request; strip it at the fetch seam
  // for those runs only (paid models keep production options byte-for-byte).
  const model = process.env.LLM_MODEL || "";
  const deps = {};
  if (model.endsWith(":free")) {
    // The 130s TTFB watchdog would fire during 429 backoff (the wait runs
    // inside the watched request); give free runs a generous budget.
    require(B + "/../../shared/lib/llm-client").setTtfbTimeoutOverride(20 * 60_000);
    // The production 120s abort would fire during 429 backoff; give free
    // runs a generous budget and let the fetch-seam waiter do the pacing.
    deps.generateText = (opts) =>
      generateText({ ...opts, abortSignal: AbortSignal.timeout(20 * 60_000) });
    const realFetch = globalThis.fetch;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    globalThis.fetch = async (url, init) => {
      for (;;) {
        let callInit = init;
        if (init && init.method === "POST" && typeof init.body === "string" && /"(thinking|reasoning_effort)"/.test(init.body)) {
          const body = JSON.parse(init.body);
          delete body.thinking;
          delete body.reasoning_effort;
          callInit = { ...init, body: JSON.stringify(body) };
        }
        const res = await realFetch(url, callInit);
        if (res.status === 429) {
          const waitMs = Math.max(5_000, Number(res.headers.get("retry-after")) * 1000 + 500);
          await res.body?.cancel();
          process.stderr.write(`(429 rate-limited, waiting ${waitMs / 1000}s)\n`);
          await sleep(waitMs);
          continue;
        }
        return res;
      }
    };
  }

  const t0 = Date.now();
  const classification = await analyzeTemplateStructure(semantic, deps);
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
