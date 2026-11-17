import fs from "node:fs";

const jobId = process.argv[2];
const cookie = fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt", "utf8").trim();
const url = `http://127.0.0.1:5000/api/v1/ai/generate-syllabus/${jobId}`;
let transportRetries = 0;
let terminal = null;
let lastBody = null;
for (let i = 0; i < 180; i += 1) {
  let res, body;
  try {
    res = await fetch(url, { headers: { Cookie: cookie } });
    body = await res.text();
  } catch (error) {
    transportRetries += 1;
    console.log(`transport throw at ${i}: ${error.message}; retry once`);
    await new Promise(r => setTimeout(r, 2000));
    try {
      res = await fetch(url, { headers: { Cookie: cookie } });
      body = await res.text();
    } catch (error2) {
      console.log(`second transport throw: ${error2.message}; aborting`);
      process.exit(2);
    }
  }
  if (res.status !== 200 && res.status !== 202) {
    transportRetries += 1;
    console.log(`transport http ${res.status} at ${i}; retry once`);
    await new Promise(r => setTimeout(r, 2000));
    res = await fetch(url, { headers: { Cookie: cookie } });
    body = await res.text();
  }
  let parsed;
  try { parsed = JSON.parse(body); } catch { parsed = {}; }
  lastBody = body;
  if (["done", "failed", "error"].includes(parsed.status)) {
    terminal = parsed.status;
    console.log(`terminal after ${i} polls: status=${terminal} http=${res.status} retries=${transportRetries}`);
    break;
  }
  await new Promise(r => setTimeout(r, 2000));
}
if (!terminal) {
  console.log(`NO TERMINAL after 180 polls; last http=${res?.status}`);
  process.exit(1);
}
fs.writeFileSync(`/tmp/opencode/retest-r12/selrem-1-${jobId}.json`, lastBody);
console.log(`saved /tmp/opencode/retest-r12/selrem-1-${jobId}.json (${lastBody.length} bytes); transport retries=${transportRetries}`);
