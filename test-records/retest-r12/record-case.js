"use strict";
// Read-only case recorder: terminal job state + events, durable proposal by
// requestId, and a per-cell diff of the proposal against the baseline snapshot.
const path = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/backend";
const fs = require("fs");
for (const line of fs.readFileSync(path + "/.env", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
}
const { prisma } = require(path + "/src/shared/lib/db");
const GUARD = "syllabus_catalog_prod_clone_20261103";
const jobId = process.argv[2];
const tag = process.argv[3] || jobId;
const payloadFile = process.argv[4];
if (!jobId) { console.error("usage: node record-case.js <jobId> <tag> [payloadFile]"); process.exit(2); }

const baseline = JSON.parse(fs.readFileSync("/tmp/opencode/retest-r12/baseline.json", "utf8")).contents;

function cellText(value) {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

(async () => {
  const [db] = await prisma.$queryRawUnsafe("SELECT current_database() AS db");
  if (db.db !== GUARD) { console.error("WRONG DB:", db.db); process.exit(3); }
  const payload = payloadFile ? JSON.parse(fs.readFileSync(payloadFile, "utf8")) : null;
  const pollFile = `/tmp/opencode/retest-r12/polljob-${jobId}.json`;
  const job = JSON.parse(fs.readFileSync(pollFile, "utf8"));
  const requestId = payload?.requestId ?? null;
  let proposal = null;
  if (requestId) {
    const [p] = await prisma.$queryRawUnsafe(
      `SELECT id, status, "requestId", "baseUpdatedAt", "expiresAt", model, groups FROM syllabus_ai_update WHERE "requestId"=$1`, requestId);
    proposal = p ?? null;
  }
  if (!proposal) {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT id, status, "requestId", "baseUpdatedAt", "expiresAt", groups FROM syllabus_ai_update
       WHERE "syllabusId"=$1 AND "createdAt" >= $2::timestamptz ORDER BY "createdAt" DESC LIMIT 1`,
      payload?.syllabusId ?? "cmweqs6rl0002u9senxnps20m", new Date(Date.now() - 30 * 60 * 1000).toISOString());
    proposal = rows[0] ?? null;
  }
  let groups = null;
  if (proposal?.groups) groups = typeof proposal.groups === "string" ? JSON.parse(proposal.groups) : proposal.groups;

  const [draft] = await prisma.$queryRawUnsafe(`SELECT contents, "updatedAt" FROM syllabus WHERE id=$1`,
    payload?.syllabusId ?? "cmweqs6rl0002u9senxnps20m");
  const current = draft.contents ?? {};

  // Draft drift (should be empty for inspect-only runs).
  const draftDiff = [];
  const keys = new Set([...Object.keys(baseline ?? {}), ...Object.keys(current ?? {})]);
  for (const key of keys) {
    const before = baseline?.[key];
    const after = current?.[key];
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    if (Array.isArray(before) && Array.isArray(after)) {
      const n = Math.max(before.length, after.length);
      for (let i = 0; i < n; i += 1) {
        const b = before[i] ?? {};
        const a = after[i] ?? {};
        for (const field of new Set([...Object.keys(b), ...Object.keys(a)])) {
          if (JSON.stringify(b[field]) === JSON.stringify(a[field])) continue;
          draftDiff.push({ key, rowIndex: i, field, before: cellText(b[field]).slice(0, 600), after: cellText(a[field]).slice(0, 600) });
        }
      }
    } else {
      draftDiff.push({ key, rowIndex: null, field: null, before: cellText(before).slice(0, 600), after: cellText(after).slice(0, 600) });
    }
  }

  // Proposed per-cell diff against the baseline.
  const proposedDiff = [];
  for (const group of groups ?? []) {
    const key = group.targetSection;
    const changes = group.changes;
    if (Array.isArray(baseline?.[key]) && changes && typeof changes === "object" && !Array.isArray(changes)) {
      for (const [rowIndex, fields] of Object.entries(changes)) {
        const b = baseline[key]?.[Number(rowIndex)] ?? {};
        for (const [field, value] of Object.entries(fields ?? {})) {
          if (JSON.stringify(b[field]) === JSON.stringify(value)) continue;
          proposedDiff.push({ groupId: group.id, key, rowIndex: Number(rowIndex), field,
            before: cellText(b[field]).slice(0, 600), after: cellText(value).slice(0, 600) });
        }
      }
    } else if (typeof changes === "string") {
      proposedDiff.push({ groupId: group.id, key, rowIndex: null, field: null,
        before: cellText(baseline?.[key]).slice(0, 600), after: cellText(changes).slice(0, 600) });
    } else if (Array.isArray(changes)) {
      changes.forEach((row, rowIndex) => {
        const b = baseline?.[key]?.[rowIndex] ?? {};
        for (const [field, value] of Object.entries(row ?? {})) {
          if (JSON.stringify(b[field]) === JSON.stringify(value)) continue;
          proposedDiff.push({ groupId: group.id, key, rowIndex, field,
            before: cellText(b[field]).slice(0, 600), after: cellText(value).slice(0, 600) });
        }
      });
    }
  }

  const record = {
    tag, jobId, requestId,
    instruction: payload?.instruction ?? null,
    mode: payload?.mode ?? null,
    includeKeys: payload?.includeKeys ?? null,
    selectedBookIds: payload?.selectedBookIds ?? [],
    exclusiveBooks: payload?.exclusiveBooks ?? null,
    status: job.status, reasonCode: job.reasonCode ?? null, error: job.error ?? null,
    events: job.events ?? [],
    proposal: proposal ? { id: proposal.id, status: proposal.status, baseUpdatedAt: proposal.baseUpdatedAt,
      expiresAt: proposal.expiresAt, model: proposal.model ?? null, groupCount: groups?.length ?? 0 } : null,
    groups: (groups ?? []).map(group => ({ id: group.id, operation: group.operation, targetSection: group.targetSection,
      authorizationMode: group.authorization?.mode ?? null,
      changesKeys: group.changes && typeof group.changes === "object" ? Object.keys(group.changes) : null,
      metadataKeys: Object.keys(group.metadata ?? {}) })),
    proposedDiff,
    draftDiff,
    draftUpdatedAt: draft.updatedAt,
  };
  const out = `/tmp/opencode/retest-r12/case-${tag}.json`;
  fs.writeFileSync(out, JSON.stringify(record, null, 1));
  console.log(JSON.stringify({ out, tag, status: record.status, reasonCode: record.reasonCode,
    proposal: record.proposal, groups: record.groups.length, proposedCells: proposedDiff.length,
    draftCells: draftDiff.length, error: record.error }, null, 1));
  await prisma.$disconnect();
})().catch(e => { console.error("ERR", e.message); process.exit(1); });
