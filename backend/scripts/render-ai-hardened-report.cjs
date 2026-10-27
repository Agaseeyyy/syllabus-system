"use strict";
// Renders a human-readable HTML report from an archived-prompt replay results.json.
// Prompt, outcome, clarification/failure text, per-section proposals and shortfalls,
// in that order — raw evidence stays available but collapsed.

const fs = require("node:fs");
const path = require("node:path");

const input = process.argv[2];
const output = process.argv[3] || path.join(path.dirname(input), "report-hardened.html");
if (!input) {
  console.error("usage: node render-ai-hardened-report.cjs <results.json> [out.html]");
  process.exit(1);
}
const report = JSON.parse(fs.readFileSync(input, "utf8"));
const rows = report.results ?? [];

const esc = (value) => String(value ?? "")
  .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const proposalOf = (row) => row.job?.proposal ?? row.job?.result?.proposal ?? null;
const backendLabel = report.api
  ?? (report.endpoint ? report.endpoint.replace(/\/api\/.*$/, "") : "localhost:5001");
const resolvedClarifications = rows.filter((row) =>
  row.previousRecordedOutcome === "clarification-returned" && row.outcome === "generated-needs-content-review");
const clarificationOf = (row) => row.job?.clarificationPrompt
  || row.job?.result?.clarificationPrompt
  || proposalOf(row)?.clarificationPrompt
  || (row.outcome === "clarification-returned" ? row.message : null);
const failureOf = (row) => row.job?.error || (row.outcome === "server-rejected-or-failed" || row.outcome === "request-or-harness-error" ? row.message : null);

function changeSize(changes) {
  if (Array.isArray(changes)) return `${changes.length} rows`;
  if (typeof changes === "string") return `${changes.length.toLocaleString()} chars`;
  if (changes && typeof changes === "object") {
    if (Array.isArray(changes.values)) return `${changes.values.length} values`;
    if (Array.isArray(changes.operations)) return `${changes.operations.length} operations`;
    return `${Object.keys(changes).length} keys`;
  }
  return "—";
}

function groupsOf(row) {
  const proposal = proposalOf(row);
  return (proposal?.groups ?? []).map((group) => ({
    section: group.targetSection,
    operation: group.operation,
    mode: group.authorization?.mode ?? "(none)",
    changes: changeSize(group.changes),
  }));
}

const tagsOf = (row) => {
  const tags = [];
  if ((row.keys ?? []).length > 1) tags.push("mixed");
  if (row.outcome === "clarification-returned") tags.push("clarified");
  else if (row.outcome === "generated-needs-content-review") tags.push("proposal");
  else tags.push("failed");
  return tags;
};

const counts = rows.reduce((all, row) => { all[row.outcome] = (all[row.outcome] || 0) + 1; return all; }, {});
const clarifications = rows.filter((row) => row.outcome === "clarification-returned");
const multiTarget = rows.filter((row) => (row.keys ?? []).length > 1);
const totalSeconds = rows.reduce((sum, row) => sum + (Number(row.seconds) || 0), 0);
const order = ["clarification-returned", "generated-needs-content-review", "proposal-contract-check-failed", "server-rejected-or-failed", "request-or-harness-error", "polling-deadline"];
const sorted = [...rows].sort((a, b) => {
  const rank = (row) => order.indexOf(row.outcome) === -1 ? order.length : order.indexOf(row.outcome);
  return rank(a) - rank(b) || (a.id ?? "").localeCompare(b.id ?? "");
});

function card(row) {
  const tags = tagsOf(row);
  const proposal = proposalOf(row);
  const groups = groupsOf(row);
  const shortfalls = proposal?.unfulfilledFacets ?? [];
  const clarification = clarificationOf(row);
  const failure = failureOf(row);
  const checks = row.checks ?? {};
  const drift = row.templateDrift ? `<span class="chip warn">template drift ${esc(row.templateDrift.selected)}</span>` : "";
  const raw = {
    outcome: row.outcome,
    groups: (proposal?.groups ?? []).map((group) => ({
      section: group.targetSection,
      operation: group.operation,
      authorization: group.authorization,
      changePreview: typeof group.changes === "string" ? group.changes.slice(0, 400) : undefined,
    })),
    validationErrors: proposal?.validationErrors ?? undefined,
    unfulfilledFacets: shortfalls.length ? shortfalls : undefined,
    error: row.job?.error ?? undefined,
    clarificationPrompt: clarification ?? undefined,
    events: (row.job?.events ?? []).slice(-8),
  };
  return `
  <article class="card" data-tags="${tags.join(" ")}">
    <header>
      <span class="case-id">${esc(row.id)} · ${esc(row.originalId)}</span>
      <span class="badge ${tags.includes("clarified") ? "warn" : tags.includes("proposal") ? "ok" : "bad"}">${esc(row.outcome)}</span>
      ${row.previousRecordedOutcome && row.previousRecordedOutcome !== row.outcome ? `<span class="chip warn">was: ${esc(row.previousRecordedOutcome)}</span>` : ""}
      <span class="seconds">${esc(row.seconds)}s</span>
    </header>
    <p class="section-label">Prompt</p>
    <blockquote class="prompt">${esc(row.instruction)}</blockquote>
    <p class="targets">Targets: ${(row.keys ?? []).map((key) => `<span class="chip">${esc(key)}</span>`).join(" ") || "<em>none</em>"} ${drift}</p>
    ${clarification ? `<div class="notice warn"><strong>Clarification returned:</strong> ${esc(clarification)}</div>` : ""}
    ${failure ? `<div class="notice bad"><strong>Failure:</strong> ${esc(failure)}</div>` : ""}
    ${groups.length ? `
      <p class="section-label">Proposal</p>
      <table class="groups">
        <thead><tr><th>Section</th><th>Operation</th><th>Review contract</th><th>Change</th></tr></thead>
        <tbody>${groups.map((group) => `<tr><td>${esc(group.section)}</td><td>${esc(group.operation)}</td><td><code>${esc(group.mode)}</code></td><td>${esc(group.changes)}</td></tr>`).join("")}</tbody>
      </table>` : ""}
    ${shortfalls.length ? `<div class="notice warn"><strong>Not delivered:</strong> ${shortfalls.map((facet) => esc(facet.reason)).join(" ")}</div>` : ""}
    <p class="checks">
      <span class="chip ${checks.hasValidatedServerProposal ? "ok" : "bad"}">server proposal ${checks.hasValidatedServerProposal ? "valid" : "invalid"}</span>
      <span class="chip ${checks.proposalTargetsWithinScope ? "ok" : "bad"}">targets in scope ${checks.proposalTargetsWithinScope ? "yes" : "no"}</span>
      <span class="chip ${checks.untargetedSuggestionsUnchanged ? "ok" : "bad"}">other sections untouched ${checks.untargetedSuggestionsUnchanged ? "yes" : "no"}</span>
    </p>
    ${row.fixtureNote ? `<p class="fixture">${esc(row.fixtureNote)}</p>` : ""}
    <details><summary>Raw evidence</summary><pre>${esc(JSON.stringify(raw, null, 2))}</pre></details>
  </article>`;
}

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hardened AI routing — archived prompt replay</title>
<style>
  :root { color-scheme: light dark; --bg:#f7f8fa; --card:#fff; --ink:#1b1f24; --muted:#5b6470; --line:#e3e7ec; --ok:#0f7b46; --warn:#9a6a00; --bad:#b3261e; --chip:#eef2f7; }
  @media (prefers-color-scheme: dark) { :root { --bg:#111418; --card:#171b20; --ink:#e8ecf1; --muted:#9aa4b2; --line:#2a313a; --chip:#222a33; } }
  * { box-sizing: border-box; }
  body { margin:0; padding:32px 20px 80px; background:var(--bg); color:var(--ink); font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
  .wrap { max-width: 980px; margin: 0 auto; }
  h1 { font-size: 24px; margin: 0 0 6px; }
  .lede { color: var(--muted); margin: 0 0 20px; }
  .summary { display:grid; grid-template-columns: repeat(auto-fit,minmax(150px,1fr)); gap:10px; margin: 0 0 18px; }
  .stat { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:12px 14px; }
  .stat b { display:block; font-size:22px; }
  .stat span { color:var(--muted); font-size:12.5px; }
  .focus { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:14px 16px; margin: 0 0 18px; }
  .focus h2 { font-size:15px; margin:0 0 8px; }
  .focus ul { margin:0; padding-left: 18px; }
  .focus li { margin: 4px 0; }
  .filters { display:flex; gap:8px; flex-wrap:wrap; margin: 8px 0 18px; }
  .filters button { border:1px solid var(--line); background:var(--card); color:var(--ink); border-radius:999px; padding:6px 12px; font-size:13px; cursor:pointer; }
  .filters button[aria-pressed="true"] { border-color: var(--ink); }
  .card { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:16px 18px; margin: 0 0 14px; }
  .card[hidden] { display:none; }
  header { display:flex; align-items:center; gap:10px; margin-bottom:10px; }
  .case-id { font-weight:600; font-size:13px; }
  .badge { font-size:11.5px; padding:3px 9px; border-radius:999px; border:1px solid currentColor; }
  .badge.ok { color:var(--ok); } .badge.warn { color:var(--warn); } .badge.bad { color:var(--bad); }
  .seconds { margin-left:auto; color:var(--muted); font-size:12px; }
  .section-label { font-size:11.5px; letter-spacing:.06em; text-transform:uppercase; color:var(--muted); margin: 12px 0 4px; }
  .prompt { margin:0; padding:10px 14px; border-left:3px solid var(--line); background:var(--chip); border-radius: 0 8px 8px 0; font-size:14.5px; white-space:pre-wrap; }
  .targets { color:var(--muted); font-size:12.5px; margin:8px 0 0; }
  .chip { display:inline-block; background:var(--chip); border:1px solid var(--line); border-radius:999px; padding:2px 8px; font-size:11.5px; }
  .chip.ok { color:var(--ok); border-color: currentColor; } .chip.warn { color:var(--warn); border-color: currentColor; } .chip.bad { color:var(--bad); border-color: currentColor; }
  .notice { margin:10px 0 0; padding:9px 12px; border-radius:8px; font-size:13.5px; border:1px solid; white-space:pre-wrap; }
  .notice.warn { border-color: color-mix(in srgb, var(--warn) 45%, transparent); background: color-mix(in srgb, var(--warn) 8%, transparent); }
  .notice.bad { border-color: color-mix(in srgb, var(--bad) 45%, transparent); background: color-mix(in srgb, var(--bad) 7%, transparent); }
  table.groups { width:100%; border-collapse:collapse; margin-top:6px; font-size:13px; }
  table.groups th, table.groups td { text-align:left; padding:6px 8px; border-bottom:1px solid var(--line); vertical-align:top; }
  table.groups th { color:var(--muted); font-weight:600; font-size:11.5px; text-transform:uppercase; letter-spacing:.05em; }
  code { font-size:12px; }
  .checks { display:flex; gap:8px; flex-wrap:wrap; margin:12px 0 0; }
  .fixture { color:var(--muted); font-size:12px; margin:10px 0 0; }
  details { margin-top:10px; }
  summary { cursor:pointer; color:var(--muted); font-size:12.5px; }
  pre { overflow:auto; max-height: 320px; background:var(--chip); padding:10px; border-radius:8px; font-size:11.5px; }
  .legend { color:var(--muted); font-size:12.5px; margin: 0 0 6px; }
</style>
</head>
<body>
<div class="wrap">
  <h1>Hardened AI routing — archived prompt replay</h1>
  <p class="lede">
    Every distinct historical prompt replayed unchanged through the same copilot endpoint the UI uses
    (<code>POST /api/v1/ai/generate-syllabus</code>), ${esc(report.concurrency ?? "?")} at a time,
    against the hardened backend at <code>${esc(backendLabel)}</code>.
    Proposals are reviewed here, never applied. Fixtures are archived contents normalised to the current template.
  </p>
  <div class="summary">
    <div class="stat"><b>${rows.length}</b><span>prompts replayed</span></div>
    <div class="stat"><b>${counts["clarification-returned"] ?? 0}</b><span>clarifications</span></div>
    <div class="stat"><b>${counts["generated-needs-content-review"] ?? 0}</b><span>proposals returned</span></div>
    <div class="stat"><b>${(counts["server-rejected-or-failed"] ?? 0) + (counts["request-or-harness-error"] ?? 0) + (counts["proposal-contract-check-failed"] ?? 0) + (counts["polling-deadline"] ?? 0)}</b><span>failed / contract</span></div>
    <div class="stat"><b>${Math.round(totalSeconds / 60)} min</b><span>wall time (sum)</span></div>
  </div>

  ${resolvedClarifications.length ? `
  <section class="focus">
    <h2>Clarifications resolved since the archive (${resolvedClarifications.length})</h2>
    <ul>${resolvedClarifications.map((row) => `<li><code>${esc(row.id)}</code> “${esc(row.instruction)}” → now ${esc(row.outcome)}</li>`).join("")}</ul>
  </section>` : ""}

  <section class="focus">
    <h2>Clarifications on explicit prompts (${clarifications.length})</h2>
    ${clarifications.length
      ? `<ul>${clarifications.map((row) => `<li><code>${esc(row.id)}</code> “${esc(row.instruction)}” → <em>${esc(clarificationOf(row) ?? "—")}</em></li>`).join("")}</ul>`
      : `<p class="legend">No prompt stopped for a clarification.</p>`}
  </section>

  <section class="focus">
    <h2>Multi-target (mixed) prompts (${multiTarget.length})</h2>
    ${multiTarget.length
      ? `<ul>${multiTarget.map((row) => `<li><code>${esc(row.id)}</code> “${esc(row.instruction)}” → ${esc(row.outcome)}${groupsOf(row).length ? ` · ${groupsOf(row).map((group) => `${esc(group.section)} (${esc(group.mode)})`).join(", ")}` : ""}</li>`).join("")}</ul>`
      : `<p class="legend">No multi-target prompt in this replay.</p>`}
  </section>

  <p class="legend">Outcomes: <code>generated-needs-content-review</code> = a validated proposal was returned for review;
  <code>clarification-returned</code> = the server asked a question instead of guessing;
  <code>server-rejected-or-failed</code> = the run ended with an error naming the reason.</p>

  <div class="filters" role="group" aria-label="Filter cases">
    <button data-filter="all" aria-pressed="true">All</button>
    <button data-filter="clarified" aria-pressed="false">Clarifications</button>
    <button data-filter="proposal" aria-pressed="false">Proposals</button>
    <button data-filter="failed" aria-pressed="false">Failed</button>
    <button data-filter="mixed" aria-pressed="false">Multi-target</button>
  </div>

  ${sorted.map(card).join("\n")}

  ${report.limitations ? `<section class="focus"><h2>Harness notes</h2><ul>${[].concat(report.limitations).map((note) => `<li>${esc(note)}</li>`).join("")}</ul></section>` : ""}
</div>
<script>
  const buttons = [...document.querySelectorAll(".filters button")];
  const cards = [...document.querySelectorAll(".card")];
  buttons.forEach((button) => button.addEventListener("click", () => {
    buttons.forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
    const filter = button.dataset.filter;
    cards.forEach((card) => {
      card.hidden = filter !== "all" && !card.dataset.tags.split(" ").includes(filter);
    });
  }));
</script>
</body>
</html>`;

fs.writeFileSync(output, html);
console.log(JSON.stringify({ output, cases: rows.length, counts, clarifications: clarifications.length, multiTarget: multiTarget.length }));
