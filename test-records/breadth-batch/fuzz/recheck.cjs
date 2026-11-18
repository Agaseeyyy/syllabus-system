// Recompute invariants from saved artifacts after checker refinements. TEST-ONLY.
const fs = require("fs");
const path = require("path");
const { checkInvariants } = require("/tmp/opencode/fuzz/check.cjs");
const OUT = "/tmp/opencode/fuzz/runs-fuzz";
const allTitles = JSON.parse(fs.readFileSync("/tmp/opencode/fuzz/all-book-titles.json", "utf8"));
const read = (dir, n, fallback) => { const p = path.join(dir, n); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : fallback; };

let changed = 0;
for (const name of fs.readdirSync(OUT)) {
  const dir = path.join(OUT, name);
  if (!fs.statSync(dir).isDirectory() || !fs.existsSync(path.join(dir, "spec.json")) || !fs.existsSync(path.join(dir, "terminal.json"))) continue;
  const spec = read(dir, "spec.json");
  const transportRaw = read(dir, "transport.json", {});
  const proposal = read(dir, "proposal.json", null);
  const ctx = {
    spec,
    submit: read(dir, "submit.json", { http: 200 }),
    pollStatuses: transportRaw.pollStatuses || [],
    terminal: read(dir, "terminal.json"),
    events: read(dir, "events.json", []),
    proposal: proposal?.proposalId ? proposal : null,
    result: read(dir, "result.json", null),
    draftBefore: read(dir, "draft-before.json", null),
    draftAfterSubmit: read(dir, "draft-after-submit.json", null),
    draftAtTerminal: read(dir, "draft-at-terminal.json", null),
    transport: transportRaw.transport || [],
    allTitles,
  };
  const inv = checkInvariants(ctx);
  const old = read(dir, "invariants.json", null);
  if (!old || JSON.stringify(old.checks) !== JSON.stringify(inv.checks)) {
    fs.writeFileSync(path.join(dir, "invariants.json"), JSON.stringify(inv, null, 2));
    changed++;
  }
  console.log(`${name}: ${inv.pass ? "ALL GREEN" : "DEFECTS " + inv.defects.map(d=>d.invariant).join(",")}`);
}
console.log("updated", changed);
