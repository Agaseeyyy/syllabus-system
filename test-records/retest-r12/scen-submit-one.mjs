import fs from "node:fs";
const payload = process.argv[2];
const body = fs.readFileSync(payload, "utf8");
const res = await fetch("http://127.0.0.1:5000/api/v1/ai/generate-syllabus", {
  method: "POST",
  headers: { "Content-Type": "application/json", Cookie: fs.readFileSync("/tmp/opencode/retest-r12/cookies.txt", "utf8").trim() },
  body,
});
const text = await res.text();
console.log(JSON.stringify({ http: res.status, body: text }));
