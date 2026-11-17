import fs from "node:fs";
import { execSync } from "node:child_process";

const jobId = process.argv[2];
const outPath = process.argv[3]; // e.g. /tmp/opencode/retest-r12/scen-p4-<jobId>.json
const COOKIE = "/tmp/opencode/retest-r12/cookies.txt";
const REPO = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";

let transportRetries = 0;
let sessionRefreshes = 0;
const cookie = () => fs.readFileSync(COOKIE, "utf8").trim();

function refreshCookies() {
  // copy helper to repo root, run, delete (per prescribed auth procedure)
  try {
    execSync(`cp /tmp/opencode/retest-r12/refresh-login.mjs ${REPO}/.refresh-login.mjs`, { stdio: "ignore" });
    execSync(`node .refresh-login.mjs`, { cwd: REPO, stdio: "ignore" });
    execSync(`rm -f ${REPO}/.refresh-login.mjs`, { stdio: "ignore" });
    sessionRefreshes += 1;
  } catch (e) {
    console.log("cookie refresh threw:", e.message);
  }
}

let terminal = null, lastBody = null, lastStatus = null;
for (let i = 0; i < 180; i += 1) {
  let res, text;
  const headers = { Cookie: cookie() };
  try {
    res = await fetch(`http://127.0.0.1:5000/api/v1/ai/generate-syllabus/${jobId}`, { headers });
    text = await res.text();
  } catch (err) {
    transportRetries += 1;
    console.log(`[${i}] transport throw: ${err.message}; retry once after 2s`);
    await new Promise(r => setTimeout(r, 2000));
    try {
      res = await fetch(`http://127.0.0.1:5000/api/v1/ai/generate-syllabus/${jobId}`, { headers: { Cookie: cookie() } });
      text = await res.text();
    } catch (err2) {
      console.log(`[${i}] second transport throw: ${err2.message}; aborting`);
      process.exit(2);
    }
  }
  if (res.status === 401 || res.status === 403) {
    sessionRefreshes += 1;
    console.log(`[${i}] auth ${res.status}; refreshing cookies`);
    refreshCookies();
    await new Promise(r => setTimeout(r, 2000));
    continue;
  }
  if (res.status !== 200 && res.status !== 202) {
    transportRetries += 1;
    console.log(`[${i}] http ${res.status}; retry once after 2s`);
    await new Promise(r => setTimeout(r, 2000));
    res = await fetch(`http://127.0.0.1:5000/api/v1/ai/generate-syllabus/${jobId}`, { headers: { Cookie: cookie() } });
    text = await res.text();
  }
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = {}; }
  lastBody = text;
  lastStatus = parsed.status;
  if (["done", "failed", "error"].includes(parsed.status)) {
    terminal = parsed.status;
    console.log(`terminal after ${i} polls: status=${terminal} http=${res.status} transportRetries=${transportRetries} sessionRefreshes=${sessionRefreshes}`);
    break;
  }
  if (i > 0 && i % 20 === 0) {
    console.log(`[${i}] status=${parsed.status}; refreshing cookies proactively`);
    refreshCookies();
  }
  await new Promise(r => setTimeout(r, 2000));
}
if (!terminal) {
  console.log(`NO TERMINAL after 180 polls; lastStatus=${lastStatus} lastHttp=${res?.status}`);
  process.exit(1);
}
fs.writeFileSync(outPath, lastBody);
console.log(`saved ${outPath} (${lastBody.length} bytes)`);
console.log(`transportRetries=${transportRetries} sessionRefreshes=${sessionRefreshes}`);
