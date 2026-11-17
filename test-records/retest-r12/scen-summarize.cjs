"use strict";
const fs = require("fs");
const { createHash } = require("crypto");
const file = process.argv[2];
const j = JSON.parse(fs.readFileSync(file, "utf8"));

const out = { file, jobId: j.jobId ?? j.id, status: j.status };
out.topKeys = Object.keys(j);

// reason / terminal error
out.error = j.error ?? null;
out.reasonCode = j.reasonCode ?? j.failureReason ?? j.error?.code ?? j.reason ?? null;
out.message = j.message ?? j.error?.message ?? null;

// events
const events = j.events ?? j.history ?? j.pipelineEvents ?? j.decisionEvents ?? [];
out.eventTypes = Array.isArray(events) ? [...new Set(events.map(e => e.type ?? e.event ?? e.kind))] : null;
out.events = Array.isArray(events) ? events : [];

// clarification
const clar = j.clarification ?? j.proposal?.clarification ?? j.result?.clarification ?? null;
out.clarification = clar;
out.clarificationSha = clar ? createHash("sha256").update(JSON.stringify(clar)).digest("hex") : null;

// proposal / ops shape
const proposal = j.proposal ?? j.result?.proposal ?? null;
if (proposal) {
  out.proposal = { id: proposal.id, status: proposal.status, keys: Object.keys(proposal) };
  const groups = proposal.groups ?? [];
  out.proposal.groupSummary = groups.map(g => ({
    key: g.key ?? g.sectionKey ?? g.scopeKey,
    strategy: g.strategy ?? g.metadata?.strategy,
    ops: (g.operations ?? g.changes ?? g.ops ?? []).map(o => ({
      type: o.type ?? o.op, key: o.key, fields: o.fields,
      value: typeof o.value === "string" ? o.value.slice(0, 400) : o.value,
    })),
  }));
}

// metadata
out.metadata = j.metadata ?? null;
console.log(JSON.stringify(out, null, 2));
