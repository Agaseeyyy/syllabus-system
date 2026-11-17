const path = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
const fs = require("fs");
for (const l of fs.readFileSync(path+"/.env","utf8").split("\n")) { const m=l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if(m&&process.env[m[1]]===undefined) process.env[m[1]]=m[2].replace(/^"(.*)"$/,"$1"); }
const { citationLinesFromReferenceText } = require(path+"/src/modules/ai/references/citation-matching");
const b = JSON.parse(fs.readFileSync("/tmp/opencode/retest-r12/baseline.json","utf8")).contents;
const bib = citationLinesFromReferenceText(String(b.suggested_additional_references ?? ""));
console.log("bibliography lines:", bib.length);
const weekly = [];
for (const r of b.learning_plan ?? []) weekly.push(...citationLinesFromReferenceText(String(r.references ?? "")));
console.log("weekly lines (with dupes):", weekly.length);
const union = [...new Set([...bib, ...weekly])].filter(Boolean);
console.log("union (sourceRegistryText):", union.length);
console.log("referenceLimit in add mode = REFERENCE_TOTAL_ENTRIES = 15");
console.log("EXCEEDS?", union.length > 15);
