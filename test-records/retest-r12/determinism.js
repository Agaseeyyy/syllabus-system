"use strict";
const fs = require("fs");
const crypto = require("crypto");
const { execFileSync } = require("child_process");
const BASE = "http://localhost:5000/api/v1/ai/generate-syllabus";
const COOKIE = "/tmp/opencode/retest-r12/cookies.txt";
const results = [];
async function post(payloadFile) {
  const out = `/tmp/opencode/retest-r12/det-submit-${Date.now()}.json`;
  execFileSync("curl", ["-s","-b",COOKIE,"-H","Content-Type: application/json","-X","POST",BASE,"--data-binary","@"+payloadFile,"-o",out], { stdio: "ignore" });
  return JSON.parse(fs.readFileSync(out,"utf8")).jobId;
}
async function poll(jobId) {
  for (let i=0;i<40;i++) {
    await new Promise(r=>setTimeout(r,10000));
    const out = `/tmp/opencode/retest-r12/det-poll-${jobId}.json`;
    execFileSync("curl", ["-s","-b",COOKIE,`${BASE}/${jobId}`,"-o",out], { stdio: "ignore" });
    const j = JSON.parse(fs.readFileSync(out,"utf8"));
    if (j.status && !["pending","running"].includes(j.status)) return j;
  }
  throw new Error("timeout "+jobId);
}
(async () => {
  const base = JSON.parse(fs.readFileSync("/tmp/opencode/retest-r12/payload.json","utf8"));
  for (let run=1; run<=2; run++) {
    const body = { ...base, requestId: "det-fixed-" + run };
    const f = `/tmp/opencode/retest-r12/det-payload-${run}.json`;
    fs.writeFileSync(f, JSON.stringify(body));
    const sha = crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0,16);
    const jobId = await post(f);
    console.log(`run ${run}: jobId=${jobId} sha=${sha}`);
    const j = await poll(jobId);
    const plan = (j.events||[]).find(e=>e.type==="citation_plan")?.message ?? "";
    const gap  = (j.events||[]).find(e=>e.type==="grounding_gap")?.message ?? "";
    const sel  = (j.events||[]).filter(e=>e.type==="citation_selection").map(e=>e.message.slice(0,120)).join(" || ");
    results.push({ run, jobId, status: j.status, reasonCode: j.reasonCode ?? null, plan, gap, sel });
    console.log(`  status=${j.status} gap="${gap.slice(0,90)}" plan="${plan.slice(0,90)}"`);
  }
  fs.writeFileSync("/tmp/opencode/retest-r12/determinism.json", JSON.stringify(results,null,1));
  const same = results[0].status === results[1].status && results[0].plan === results[1].plan;
  console.log("\nIDENTICAL OUTCOME:", same);
})().catch(e=>{console.error("ERR",e.message);process.exit(1)});
