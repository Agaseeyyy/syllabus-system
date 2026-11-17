"use strict";
const fs = require("fs");
const { createHash } = require("crypto");
const runs = [
  ["P4", "170fd594cfd7a44dfa04ee5b", "/tmp/opencode/retest-r12/scen-p4-170fd594cfd7a44dfa04ee5b.json"],
  ["C2r", "1611dcbf480679fe3ccd03c9", "/tmp/opencode/retest-r12/scen-c2r-1611dcbf480679fe3ccd03c9.json"],
  ["C1r", "21d16aeddfe6cec15008bc22", "/tmp/opencode/retest-r12/scen-c1r-21d16aeddfe6cec15008bc22.json"],
  ["full", "42dbc6cd4226132cee82d2ab", "/tmp/opencode/retest-r12/scen-full-42dbc6cd4226132cee82d2ab.json"],
  ["fil", "a2e3edd36ec996ef6fa87781", "/tmp/opencode/retest-r12/scen-fil-a2e3edd36ec996ef6fa87781.json"],
];
for (const [name, jobId, file] of runs) {
  const j = JSON.parse(fs.readFileSync(file, "utf8"));
  const events = j.events ?? [];
  const modelEvt = events.find(e => e.type === "model");
  const clar = j.proposal?.clarification ?? null;
  const sha = clar ? createHash("sha256").update(JSON.stringify(clar)).digest("hex") : null;
  const evtTypes = events.map(e => e.type);
  console.log(JSON.stringify({
    name, jobId, status: j.status, reasonCode: j.reasonCode ?? null,
    proposalStatus: j.proposal?.status ?? null,
    proposalId: j.proposal?.proposalId ?? null,
    modelEvent: modelEvt?.message ?? null,
    eventTypes: evtTypes,
    clarificationSha: sha,
    supported: clar?.supportedBookIds ?? null,
    unsupported: clar?.bookIds ?? null,
  }));
}
