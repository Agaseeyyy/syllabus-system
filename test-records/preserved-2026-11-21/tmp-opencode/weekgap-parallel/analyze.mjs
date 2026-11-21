"use strict";
import fs from "node:fs";
const OUT = "/tmp/opencode/weekgap-parallel";
const tags = process.argv.slice(2).length ? process.argv.slice(2) : ["A1", "A2", "B1", "B2"];
const rows = [];
for (const tag of tags) {
  const p = `${OUT}/${tag}-poll.json`;
  if (!fs.existsSync(p)) { console.log(tag, "MISSING POLL"); continue; }
  const job = JSON.parse(fs.readFileSync(p, "utf8"));
  let summary = {};
  try { summary = JSON.parse(fs.readFileSync(`${OUT}/${tag}-summary.json`, "utf8")); } catch {}
  const events = job.events ?? [];
  const find = re => events.find(e => re.test(String(e.message ?? "")))?.message ?? "";
  const timing = find(/assessment model calls:/i);
  const plan = find(/Assessment calls:/i);
  const wgEvent = find(/Week-gap targeted discovery/i);
  const calls = (String(plan).match(/Assessment calls:\s*(\d+)\/(\d+)/) ?? [])[1] ?? "?";
  const modelMs = (String(timing).match(/assessment model calls:\s*(\d+)ms/) ?? [])[1] ?? "?";
  const peak = (String(timing).match(/peak (\d+) in flight/) ?? [])[1] ?? "?";
  const elapsed = (String(plan).match(/elapsed (\d+)s/) ?? [])[1] ?? "?";
  const wgMs = (String(wgEvent).match(/in (\d+)ms/) ?? [])[1] ?? "?";
  const groups = job.proposal?.groups ?? [];
  const md = groups.map(g => g.metadata?.weekGapDiscovery).filter(Boolean);
  const jobMd = job.weekGapDiagnostics ?? null;
  const source = jobMd ?? md[0] ?? null;
  const weeks = (source?.weeks ?? []).map(w => ({ ref: w.weekRef, staged: w.staged?.length ?? 0,
    judged: w.judged?.length ?? 0, notJudged: w.notJudged?.length ?? 0, reason: w.notJudgedReason ?? null }));
  rows.push({ tag, jobId: summary.jobId ?? job.id, terminal: summary.terminal ?? job.status,
    durationMs: summary.durationMs, calls, maxCalls: 32, modelMs, peak, elapsed,
    wgMs, wgPhase: source ? { enabled: source.enabled, weeksAttempted: source.weeksAttempted,
      candidatesAdded: source.candidatesAdded, elapsedMs: source.elapsedMs, skippedReason: source.skippedReason } : null,
    weeks, wgEvent: wgEvent || null, plan: plan || null, timing: timing || null });
}
console.log(JSON.stringify(rows, null, 2));
