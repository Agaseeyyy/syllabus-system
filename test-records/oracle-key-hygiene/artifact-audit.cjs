"use strict";
// Masked audit of this directory: report file/count of UNMASKED credential tokens only.
const fs = require("node:fs");
const path = require("node:path");
const dir = __dirname;
const report = { generatedAt: new Date().toISOString(), files: [] };
for (const name of fs.readdirSync(dir)) {
  const file = path.join(dir, name);
  if (!fs.statSync(file).isFile()) continue;
  const text = fs.readFileSync(file, "utf8");
  const unmaskedKeyToken = (text.match(/\bAIza(?!<MASKED>)[A-Za-z0-9_-]{6,}/g) ?? []).length;
  const unmaskedKeyValue = (text.match(/([?&](?:key|api_key|apikey|token|access_token)=)(?!<TOKEN>|<REDACTED>)[^&#\s"']+/gi) ?? []).length;
  report.files.push({ file: name, unmaskedKeyToken, unmaskedKeyValue });
}
console.log(JSON.stringify(report, null, 2));
