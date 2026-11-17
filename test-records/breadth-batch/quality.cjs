// quality.cjs — deep quality extraction for one run. Correct LP schema.
// Usage: node quality.cjs <tag>
const fs = require("node:fs");
const path = require("node:path");
const tag = process.argv[2];
const dir = path.join("/tmp/opencode/breadth/runs", tag);
const rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch { return null; } };
const payload = rd("payload.json");
const terminal = rd("terminal.json");
const events = rd("events.json") || [];
const proposal = rd("proposal.json");
const result = rd("result.json");
const timings = rd("timings.json");

const strip = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const isEmpty = (v) => v == null || (Array.isArray(v) ? v.length === 0 : strip(v) === "");
const out = {};
out.tag = tag;
out.mode = payload?.mode;
out.instruction = payload?.instruction;
out.selectedBookIds = payload?.selectedBookIds;
out.exclusiveBooks = payload?.exclusiveBooks;
out.isRevision = payload?.isRevision;
out.includeKeys = payload?.includeKeys ?? null;
out.status = terminal?.status;
out.reasonCode = terminal?.reasonCode;
out.error = terminal?.error;
out.requiresClarification = terminal?.requiresClarification;
out.clarificationPrompt = terminal?.clarificationPrompt;
out.timings = timings;
out.eventCount = events.length;
out.modelEvent = events.find(e => e.type === "model")?.message ?? null;
out.eventTypes = [...new Set(events.map(e => e.type))];
out.eventMessages = events.map(e => ({ type: e.type, message: strip(e.message).slice(0, 300) }));
out.proposalId = proposal?.proposalId ?? null;
out.proposalStatus = proposal?.status ?? null;
out.groups = (proposal?.groups || []).map(g => ({ op: g.operation, target: g.targetSection, len: typeof g.changes === "string" ? g.changes.length : JSON.stringify(g.changes ?? "").length }));

const sug = result?.suggestion || {};
const LP_FIELDS = ["content_area", "desired_learning_outcomes", "teaching_learning_activities", "assessment_tasks", "references", "resources_materials", "time_frame"];
const lp = sug.learning_plan || [];
out.lpRows = lp.length;
out.lpWeeks = lp.map(r => strip(r.time_frame).slice(0, 32));
out.lpFieldFill = {};
for (const f of LP_FIELDS) {
  out.lpFieldFill[f] = `${lp.filter(r => !isEmpty(r[f])).length}/${lp.length}`;
}
// refs cited in LP — split on Koha-link boundaries (each ref ends with a koha URL)
const refs = [];
for (const r of lp) {
  const v = r.references;
  if (Array.isArray(v)) v.forEach(x => refs.push(strip(x)));
  else if (!isEmpty(v)) {
    const text = strip(v);
    // split after each koha detail link
    const parts = text.split(/(?<=biblionumber=\d+\.)/).map(x => x.trim()).filter(x => x.length > 20);
    if (parts.length) parts.forEach(p => refs.push(p));
    else refs.push(text);
  }
}
out.lpRefCount = refs.length;
out.lpRefs = refs;
out.lpRefSamples = refs.slice(0, 8);
out.outcomesRaw = sug.course_outcomes ?? null;
out.outcomes = Array.isArray(sug.course_outcomes) ? sug.course_outcomes.map(o => typeof o === "string" ? strip(o) : strip(o?.text ?? o?.outcome ?? JSON.stringify(o))) : null;
const sr = sug.suggested_additional_references;
out.suggestedRefsType = typeof sr;
const srText = typeof sr === "string" ? strip(sr) : (Array.isArray(sr) ? sr.map(strip).join("\n") : "");
out.suggestedRefsText = srText.slice(0, 2000);
out.suggestedRefCount = srText ? srText.split(/\n+/).filter(x => x.trim().length > 15).length : 0;
out.apaYearPattern = (srText.match(/\((\d{4})\)/g) || []).length;
out.bareYearPattern = (srText.match(/\.\s(\d{4})\./g) || []).length;
out.kohaLinks = (srText.match(/library\.cspc\.edu\.ph/g) || []).length;
out.lpKohaLinks = (refs.join(" ").match(/library\.cspc\.edu\.ph/g) || []).length;
out.lpNaRefs = refs.filter(r => /^N\/A\.?$/i.test(r.trim())).length;
out.sectionsPresent = Object.keys(sug);
// language check (Filipino markers)
out.filipinoMarkers = (strip(JSON.stringify(sug)).match(/\b(ng|mga|ang|sa|para|ay|na)\b/gi) || []).length;

fs.writeFileSync(path.join(dir, "quality.json"), JSON.stringify(out, null, 2));
console.log(`=== ${tag} ===`);
console.log("status:", out.status, "| reason:", out.reasonCode, "| err:", JSON.stringify(out.error));
console.log("clarification:", out.requiresClarification, "| prompt:", JSON.stringify(out.clarificationPrompt));
console.log("timings:", JSON.stringify(timings));
console.log("model:", out.modelEvent);
console.log("proposal:", out.proposalId, out.proposalStatus, "| groups:", out.groups.map(g => `${g.op}:${g.target}(${g.len})`).join(" "));
console.log("sections:", out.sectionsPresent.join(","));
console.log("LP rows:", out.lpRows, "| fill:", JSON.stringify(out.lpFieldFill));
console.log("LP refs:", out.lpRefCount, "| suggestedRefs:", out.suggestedRefCount, "| APA(YYYY):", out.apaYearPattern, "| bare:", out.bareYearPattern, "| koha:", out.kohaLinks);
console.log("weeks:", out.lpWeeks.join(" | "));
