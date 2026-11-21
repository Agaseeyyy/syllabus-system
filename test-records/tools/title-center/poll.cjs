"use strict";
const fs = require("fs");
const { execFileSync } = require("child_process");
const REPO = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const COOKIE = "/tmp/opencode/title-center/cookies.txt";
const BASE = "http://127.0.0.1:5000/api/v1/ai/generate-syllabus";
const jobId = process.argv[2];
const outPath = process.argv[3];

function refresh() {
  try {
    execFileSync("cp", ["/tmp/opencode/title-center/refresh-login.mjs", `${REPO}/.title-center-refresh-login.mjs`]);
    execFileSync("node", [".title-center-refresh-login.mjs"], { cwd: REPO, stdio: "ignore" });
    execFileSync("rm", ["-f", `${REPO}/.title-center-refresh-login.mjs`]);
    console.log("cookies refreshed");
  } catch (e) { console.log("refresh threw:", e.message); }
}

(async () => {
  let terminal = null, last = null;
  for (let i = 0; i < 180; i += 1) {
    await new Promise(r => setTimeout(r, 3000));
    let res, text;
    try {
      res = await fetch(`${BASE}/${jobId}`, { headers: { Cookie: fs.readFileSync(COOKIE, "utf8").trim() } });
      text = await res.text();
    } catch (e) { console.log(`[${i}] transport: ${e.message}`); continue; }
    if (res.status === 401 || res.status === 403) { refresh(); continue; }
    try { last = JSON.parse(text); } catch { continue; }
    const s = last.status;
    if (["done", "failed", "error"].includes(s)) { terminal = s; console.log(`terminal after ${i} polls: ${s} http=${res.status}`); break; }
    if (i % 10 === 0) console.log(`[${i}] status=${s} reason=${last.reasonCode ?? null}`);
  }
  if (!terminal) { console.log("NO TERMINAL", JSON.stringify(last).slice(0, 400)); process.exit(1); }
  fs.writeFileSync(outPath, JSON.stringify(last, null, 2));
  console.log("saved", outPath, fs.statSync(outPath).size, "bytes");
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
