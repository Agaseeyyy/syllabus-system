"use strict";
const fs = require("fs");
const draft = require("/tmp/opencode/retest-r12/scen-draft-current.json");
const j = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const g = j.proposal.groups[0];
const changes = g.changes; // array of row objects
const before = draft.contents.learning_plan;
console.log("operation:", g.operation, "| target:", g.targetSection);
console.log("changes rows:", changes.length, "| before rows:", before.length);
console.log("\n=== REFERENCES-CELL DIFF (per row) ===");
let changedRefs = 0, changedOther = 0;
for (let i = 0; i < Math.max(changes.length, before.length); i += 1) {
  const oldRow = before[i] ?? {};
  const newRow = changes[i] ?? {};
  const oldRef = (oldRow.references ?? "");
  const newRef = (newRow.references ?? "");
  const refChanged = oldRef !== newRef;
  if (refChanged) changedRefs += 1;
  // detect any other field changes
  const otherChanged = Object.keys({ ...oldRow, ...newRow }).filter(k => k !== "references" && (oldRow[k] !== newRow[k]) && !k.startsWith("_"));
  if (otherChanged.length) changedOther += 1;
  if (refChanged || otherChanged.length) {
    console.log(`\nrow ${i} (${newRow.time_frame ?? oldRow.time_frame ?? "?"}):`);
    if (refChanged) {
      console.log("  OLD refs:", JSON.stringify(oldRef));
      console.log("  NEW refs:", JSON.stringify(newRef));
    }
    if (otherChanged.length) console.log("  OTHER changed fields:", otherChanged.join(", "));
  }
}
console.log(`\nrows with references change: ${changedRefs}; rows with other changes: ${changedOther}`);

// source identity check on Weeks 5-6 (row 3)
const row3 = changes[3] ?? {};
console.log("\n=== Weeks 5-6 (row 3) proposed references ===");
console.log(row3.references);
const NEW = String(row3.references ?? "");
console.log("\ncontains Almaweri/Routing&Switching:", NEW.includes("Routing & Switching"));
console.log("contains Jena/Packet Tracer:", NEW.includes("Packet Tracer"));
console.log("contains unselected 'Shin'/enterprise:", NEW.includes("Shin") || NEW.includes("enterprise network"));
