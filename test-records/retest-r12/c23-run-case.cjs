"use strict";
const fs = require("fs");

const cookie = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt", "utf8").trim();
const tag = process.argv[2] || "c23-1";
const payloadPath = `/tmp/opencode/retest-r12/case-payload-${tag}.json`;
const body = JSON.parse(fs.readFileSync(payloadPath, "utf8"));

let retries = 0;
async function requestOnce(url, options) {
  const res = await fetch(url, options);
  if ((res.status === 429 || res.status >= 500) && retries < 1) {
    retries++;
    return requestOnce(url, options);
  }
  return res;
}

(async () => {
  const post = await requestOnce("http://127.0.0.1:5000/api/v1/ai/generate-syllabus", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(body),
  });
  const postText = await post.text();
  console.log("POST status", post.status, postText.slice(0, 400));
  if (!post.ok) { console.log("RETRIES", retries); process.exit(1); }
  const job = JSON.parse(postText);
  const jobId = job.jobId || job.id || job.job?.id;
  console.log("jobId", jobId);
  if (!jobId) { console.log("NO JOBID", JSON.stringify(job).slice(0, 2000)); process.exit(1); }

  let result;
  for (let i = 0; i < 120; i++) {
    const res = await requestOnce(`http://127.0.0.1:5000/api/v1/ai/generate-syllabus/${encodeURIComponent(jobId)}`, {
      headers: { Cookie: cookie },
    });
    const text = await res.text();
    let view;
    try { view = JSON.parse(text); } catch { view = { raw: text }; }
    const status = view.status || view.job?.status;
    if (i % 5 === 0) console.log("poll", i, "status", status);
    if (["done", "failed", "cancelled", "error"].includes(status)) { result = view; break; }
    await new Promise(r => setTimeout(r, 2000));
  }
  const out = `/tmp/opencode/retest-r12/${tag}-${jobId}.json`;
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log("FINAL", JSON.stringify({ jobId, status: result?.status, out, retries }));
})().catch((e) => { console.error("ERR", e); process.exit(1); });
