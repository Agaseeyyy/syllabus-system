"use strict";

// §129 — masked log sweep. Emits file, match count and line numbers ONLY.
// Never reads a matched line into the report or an artifact.

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const files = ["/tmp/opencode/backend-main.log"];
const pm2 = path.join(os.homedir(), ".pm2/logs");
if (fs.existsSync(pm2)) {
  for (const name of fs.readdirSync(pm2)) {
    if (name.endsWith(".log")) files.push(path.join(pm2, name));
  }
}
const report = { generatedAt: new Date().toISOString(), files: [] };
for (const file of files) {
  const row = { file, exists: fs.existsSync(file) };
  if (row.exists) {
    let text;
    try { text = fs.readFileSync(file, "utf8"); } catch (error) { row.error = String(error?.code ?? "read_error"); text = ""; }
    const lines = text.split(/\r?\n/);
    const hits = [];
    lines.forEach((line, index) => {
      if (/\bAIza[A-Za-z0-9_-]{6,}/.test(line) || /[?&](?:key|api_key|apikey|token|access_token)=/i.test(line)) {
        hits.push(index + 1); // line number only
      }
    });
    row.lineCount = lines.length;
    row.matchCount = hits.length;
    row.matchLineNumbers = hits.slice(0, 200);
  }
  report.files.push(row);
}
console.log(JSON.stringify(report, null, 2));
