// §51: replay a proposal's operation group against the draft cell to obtain
// the RENDERED cell without applying anything to the database.
// Usage: node verify-cell.cjs <runTag>
const fs = require("node:fs");
const path = require("node:path");
const { applyOperationGroup } = require("/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend/src/modules/ai/generation/operation-executor");

const tag = process.argv[2];
const dir = path.join("/tmp/opencode/breadth/fmt-fix/runs", tag);
const before = JSON.parse(fs.readFileSync(path.join(dir, "cell-before.json"), "utf8")).text;
const proposal = JSON.parse(fs.readFileSync(path.join(dir, "proposal.json"), "utf8"));
const group = (proposal.groups ?? []).find(g => g.targetSection === "suggested_additional_references");
if (!group) {
  console.log(JSON.stringify({ tag, error: "no references group" }));
  process.exit(0);
}
const key = group.targetSection;
const structure = JSON.parse(fs.readFileSync("/tmp/opencode/breadth/fmt-fix/investigation/template-structure.json", "utf8"));
let rendered = before;
let error = null;
try {
  rendered = applyOperationGroup(before, group.authorization, group.changes, structure);
} catch (e) {
  error = e.message;
}
fs.writeFileSync(path.join(dir, "rendered-cell.json"), JSON.stringify({ key, rendered, error }, null, 2));
console.log(JSON.stringify({ tag, status: error ? "ERROR" : "OK", before: before?.length ?? 0, after: rendered?.length ?? 0, error }));
