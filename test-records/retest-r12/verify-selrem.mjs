import fs from "node:fs";
import crypto from "node:crypto";

const file = process.argv[2];
const raw = fs.readFileSync(file, "utf8");
const job = JSON.parse(raw);
const EXPECTED_SHA = "f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb";

console.log("status:", job.status);

// Occurrences of the removed strings anywhere in the terminal payload.
let selCount = 0, panelCount = 0;
for (const needle of ["selectionSummary", "Selected source assessment"]) {
  let idx = 0, count = 0;
  while ((idx = raw.indexOf(needle, idx)) !== -1) { count += 1; idx += needle.length; }
  if (needle === "selectionSummary") selCount = count; else panelCount = count;
}
console.log('"selectionSummary" occurrences:', selCount);
console.log('"Selected source assessment" occurrences:', panelCount);

// Model event (M2).
const events = job.events ?? [];
const modelEvents = events.filter(e => e.type === "model" || (typeof e === "string" && e.startsWith("Model:")));
console.log("model events:", modelEvents.length);
for (const e of modelEvents) console.log("  ", JSON.stringify(e).slice(0, 200));

// Clarification question: find it in the proposal.
const proposal = job.proposal ?? job.result?.proposal ?? null;
function findClarification(obj, path = "", seen = new Set()) {
  if (!obj || typeof obj !== "object" || seen.has(obj)) return null;
  seen.add(obj);
  if (obj.kind === "unsupported_selection") return { path, value: obj };
  for (const [k, v] of Object.entries(obj)) {
    const found = findClarification(v, path ? `${path}.${k}` : k, seen);
    if (found) return found;
  }
  return null;
}
const clarification = findClarification(job);
if (clarification) {
  const q = clarification.value;
  console.log("clarification path:", clarification.path);
  console.log("clarification kind:", q.kind, "reason:", q.reason);
  const canon = JSON.stringify({ kind: q.kind, bookIds: q.bookIds, reason: q.reason });
  const sha = crypto.createHash("sha256").update(canon).digest("hex");
  console.log("canonical clarification SHA-256:", sha);
  console.log("SHA matches known-good:", sha === EXPECTED_SHA);
  console.log("unsupported bookIds:", JSON.stringify(q.bookIds));
  console.log("supportedBookIds:", JSON.stringify(q.supportedBookIds));
} else {
  console.log("clarification: NOT FOUND");
}

// Events mentioning citation_selection (selection outcome) for tuple evidence.
for (const e of events) {
  if (/selected book|selection|citation/i.test(typeof e === "string" ? e : JSON.stringify(e))) {
    console.log("selection event:", JSON.stringify(e).slice(0, 250));
  }
}
