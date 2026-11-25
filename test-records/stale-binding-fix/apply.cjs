"use strict";
// Replay an apply decision against the durable proposal on a disposable clone.
// Usage: node apply.cjs LABEL CLONE PROPOSAL MODE
//   MODE=reject-one  -> accept both groups, reject one cited row's topic cell
//   MODE=accept-all  -> accept both groups with no field decisions
const fs = require("node:fs");
const path = require("node:path");
const { topicSnapshotHash } = require("../../backend/src/modules/ai/references/plan-topics");
const ROOT = __dirname;
const BASE = process.env.BASE || "http://127.0.0.1:5000";
const API = `${BASE}/api/v1`;
let COOKIE = fs.readFileSync(path.join(ROOT, "cookie.txt"), "utf8").trim();

async function relogin() {
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({ email: "qa-instructor@cspc.edu.ph", password: "QAPassword123!" }),
  });
  if (!res.ok) throw new Error(`relogin ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie")];
  COOKIE = setCookies.filter(Boolean).map(c => c.split(";")[0]).join("; ");
  fs.writeFileSync(path.join(ROOT, "cookie.txt"), COOKIE, { mode: 0o600 });
}
async function json(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { ...(opts.headers ?? {}), Cookie: COOKIE,
    ...(opts.body ? { "Content-Type": "application/json" } : {}) } });
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { status: res.status, body, text };
}
async function draft(id) {
  let r = await json(`${API}/syllabus/${id}`);
  if (r.status === 401) { await relogin(); r = await json(`${API}/syllabus/${id}`); }
  if (r.status !== 200) throw new Error(`draft ${r.status}: ${r.text.slice(0, 200)}`);
  return r.body;
}
(async () => {
  const [label, clone, proposalId, mode] = process.argv.slice(2);
  if (!label || !clone || !proposalId || !mode) throw new Error("usage: apply.cjs LABEL CLONE PROPOSAL MODE");
  const before = await draft(clone);
  const proposal = (await json(`${API}/syllabus/${clone}/ai-updates/pending`)).body;
  const found = (proposal?.proposals ?? []).find(p => p.proposalId === proposalId);
  const groups = found?.groups ?? [];
  const lp = groups.find(g => g.targetSection === "learning_plan");
  // Pick a cited row whose binding is to the PROPOSED topic (the declined-topic
  // shape). Bindings to an already-saved topic cannot produce the 409.
  const firstCited = (lp?.metadata?.referenceMapping ?? []).find(mapping => {
    const row = lp?.changes?.[mapping.rowIndex];
    return row && mapping.topicHash === topicSnapshotHash(row[mapping.topicField]);
  }) ?? lp?.metadata?.referenceMapping?.[0];
  const rejectKeys = new Set(mode === "reject-week1" ? [JSON.stringify([0, firstCited?.topicField ?? "content_area"])]
    : firstCited ? [JSON.stringify([firstCited.rowIndex, firstCited.topicField])] : []);
  // Week 1's topic is also rewritten by program standards managed values on
  // this draft; declining it too isolates the cascade from that drift.
  if (mode.startsWith("reject-two") && lp?.changes?.[0]) rejectKeys.add(JSON.stringify([0, firstCited?.topicField ?? "content_area"]));
  // Faithful "Accept all": every changed editable cell is accepted except the
  // one cited topic cell under test, which is rejected (kept at baseline).
  const decisions = [];
  const draftContents = before.contents ?? before;
  for (const group of groups) {
    if (!Array.isArray(group.changes)) continue;
    for (const [rowIndex, row] of group.changes.entries()) {
      if (!row || typeof row !== "object") continue;
      for (const field of Object.keys(row)) {
        if (field.startsWith("_")) continue;
        const base = draftContents[group.targetSection]?.[rowIndex]?.[field];
        if (JSON.stringify(base) === JSON.stringify(row[field])) continue;
        const key = JSON.stringify([rowIndex, field]);
        decisions.push({ groupId: group.id, rowIndex, field,
          decision: rejectKeys.has(key) && mode.startsWith("reject") ? "reject" : "accept" });
      }
    }
  }
  const selectedIds = mode.endsWith("-section") && lp ? [lp.id] : groups.map(g => g.id);
  const payload = { groupIds: selectedIds,
    ...(mode.startsWith("reject") ? { fieldDecisions: decisions.filter(d => selectedIds.includes(d.groupId)) } : {}) };
  fs.writeFileSync(path.join(ROOT, `${label}-apply-request.json`), JSON.stringify(payload, null, 2));
  let res = await json(`${API}/syllabus/${clone}/ai-updates/${proposalId}/apply`, { method: "POST", body: JSON.stringify(payload) });
  if (res.status === 401) { await relogin(); res = await json(`${API}/syllabus/${clone}/ai-updates/${proposalId}/apply`, { method: "POST", body: JSON.stringify(payload) }); }
  const after = await draft(clone);
  const receipt = {
    label, clone, proposalId, mode, at: new Date().toISOString(),
    request: payload,
    responseStatus: res.status,
    response: res.body,
    rawResponse: res.text.slice(0, 4000),
    beforeUpdatedAt: before.updatedAt, afterUpdatedAt: after.updatedAt,
    contentChanged: JSON.stringify(before.contents) !== JSON.stringify(after.contents),
    beforeRows: Array.isArray(before.contents?.learning_plan) ? before.contents.learning_plan.map(r => ({
      rowId: r._rowId, topic: String(r.content_area ?? "").slice(0, 180), refs: String(r.references ?? "") })) : [],
    afterRows: Array.isArray(after.contents?.learning_plan) ? after.contents.learning_plan.map(r => ({
      rowId: r._rowId, topic: String(r.content_area ?? "").slice(0, 180), refs: String(r.references ?? ""),
      hasMapping: Boolean(r._referenceMapping) })) : [],
    beforeReferences: before.contents?.references ?? null,
    afterReferences: after.contents?.references ?? null,
  };
  fs.writeFileSync(path.join(ROOT, `${label}-apply-response.json`), JSON.stringify(receipt, null, 2));
  console.log(label, "apply", res.status, JSON.stringify(res.body).slice(0, 900));
  console.log(label, "contentChanged", receipt.contentChanged, "rows", receipt.afterRows.length);
})().catch(e => { console.error(e); process.exit(1); });
