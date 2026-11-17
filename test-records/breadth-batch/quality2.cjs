// quality2.cjs — deep quality extraction for runs2 (reruns). TEST-ONLY.
// Usage: node quality2.cjs <tag>
const fs = require("node:fs");
const path = require("node:path");
const tag = process.argv[2];
const dir = path.join("/tmp/opencode/breadth/runs2", tag);
const rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch { return null; } };
const payload = rd("payload.json");
const terminal = rd("terminal.json");
const events = rd("events.json") || [];
const proposal = rd("proposal.json");
const result = rd("result.json");
const timings = rd("timings.json");
const submit = rd("submit.json");
const transport = rd("transport.json");

const strip = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const ENTITY = /&(?:amp|lt|gt|quot|#\d+|#x[0-9a-f]+);|<[a-z][^>]*>/i;
const isEmpty = (v) => v == null || (Array.isArray(v) ? v.length === 0 : strip(v) === "");
const out = {
  tag,
  mode: payload?.mode,
  instruction: payload?.instruction,
  selectedBookIds: payload?.selectedBookIds,
  exclusiveBooks: payload?.exclusiveBooks,
  includeKeys: payload?.includeKeys ?? null,
  status: terminal?.status ?? terminal?.stage,
  http: terminal?.http,
  submitHttp: submit?.http,
  reasonCode: terminal?.reasonCode,
  error: terminal?.error,
  requiresClarification: terminal?.requiresClarification,
  clarificationPrompt: terminal?.clarificationPrompt,
  timings,
  eventCount: events.length,
  modelEvent: events.find(e => e.type === "model")?.message ?? null,
  eventTypes: [...new Set(events.map(e => e.type))],
  eventMessages: events.map(e => ({ type: e.type, message: e.message })),
  refusals: events.filter(e => e.type === "failed").map(e => e.message),
  proposalId: proposal?.proposalId ?? null,
  proposalStatus: proposal?.status ?? null,
  groups: (proposal?.groups || []).map(g => ({ op: g.operation, target: g.targetSection, len: typeof g.changes === "string" ? g.changes.length : JSON.stringify(g.changes ?? "").length })),
  transportEvents: (transport?.transport || []).map(t => ({ event: t.event, status: t.status, action: t.action, detail: t.detail })),
};

// D2/D3 refusal-clean check across every human-facing string
const humanTexts = [terminal?.error, terminal?.clarificationPrompt, ...events.map(e => e.message), JSON.stringify(proposal?.groups ?? [])];
out.refusalHtmlEntities = humanTexts.filter(t => typeof t === "string" && ENTITY.test(t)).map(t => String(t).slice(0, 400));

const sug = result?.suggestion || {};
const LP_FIELDS = ["content_area", "desired_learning_outcomes", "teaching_learning_activities", "assessment_tasks", "references", "resources_materials", "time_frame"];
const lp = sug.learning_plan || [];
out.lpRows = lp.length;
out.lpWeeks = lp.map(r => strip(r.time_frame).slice(0, 40));
out.lpFieldFill = {};
for (const f of LP_FIELDS) out.lpFieldFill[f] = `${lp.filter(r => !isEmpty(r[f])).length}/${lp.length}`;

const refs = [];
for (const r of lp) {
  const v = r.references;
  if (Array.isArray(v)) v.forEach(x => refs.push(strip(x)));
  else if (!isEmpty(v)) {
    const text = strip(v);
    const parts = text.split(/(?<=biblionumber=\d+\.)/).map(x => x.trim()).filter(x => x.length > 20);
    if (parts.length) parts.forEach(p => refs.push(p)); else refs.push(text);
  }
}
out.lpRefCount = refs.length;
out.lpRefSamples = refs.slice(0, 10);
out.lpNaRefs = refs.filter(r => /^N\/A\.?$/i.test(r.trim())).length;

const sr = sug.suggested_additional_references;
const srText = typeof sr === "string" ? strip(sr) : (Array.isArray(sr) ? sr.map(strip).join("\n") : "");
out.suggestedRefsText = srText.slice(0, 3000);
out.suggestedRefCount = srText ? srText.split(/\n+/).filter(x => x.trim().length > 15).length : 0;
out.apaYearPattern = (srText.match(/\((\d{4})\)/g) || []).length;
out.bareYearPattern = (srText.match(/\.\s(\d{4})\./g) || []).length;
out.kohaLinks = (srText.match(/library\.cspc\.edu\.ph/g) || []).length;
out.lpKohaLinks = (refs.join(" ").match(/library\.cspc\.edu\.ph/g) || []).length;

// YEAR-FLOOR: existing suggested refs years vs generated years
const existingSr = payload?.currentContents?.suggested_additional_references;
const existingText = typeof existingSr === "string" ? strip(existingSr) : (Array.isArray(existingSr) ? existingSr.map(strip).join(" ") : "");
out.existingRefYears = (existingText.match(/\b(19|20)\d{2}\b/g) || []).map(Number);
out.existingRefText = existingText.slice(0, 1500);
out.generatedRefYears = (srText.match(/\b(19|20)\d{2}\b/g) || []).map(Number);
out.yearFloor = out.existingRefYears.length ? Math.min(...out.existingRefYears) : null;
out.belowFloorYears = out.yearFloor ? out.generatedRefYears.filter(y => y < out.yearFloor) : [];

// Language / Filipino parsing
const allOut = strip(JSON.stringify(sug));
out.filipinoMarkers = (allOut.match(/\b(ng|mga|ang|sa|para|ay|na|itinatag|idagdag|napiling|akat|mula|hanggang)\b/gi) || []).length;
out.filipinoSamples = (allOut.match(/[^.]*\b(ng|mga|ang|ay|itinatag|idagdag|napiling)\b[^.]*\./gi) || []).slice(0, 5);
out.sectionsPresent = Object.keys(sug);

fs.writeFileSync(path.join(dir, "quality.json"), JSON.stringify(out, null, 2));
console.log(`=== ${tag} ===`);
console.log("status:", out.status, "| reason:", out.reasonCode, "| http:", out.http, "submit:", out.submitHttp);
console.log("error:", JSON.stringify(out.error));
console.log("clarification:", out.requiresClarification, "| prompt:", JSON.stringify(out.clarificationPrompt));
console.log("timings:", JSON.stringify(timings));
console.log("model:", out.modelEvent);
console.log("proposal:", out.proposalId, out.proposalStatus, "| groups:", out.groups.map(g => `${g.op}:${g.target}(${g.len})`).join(" "));
console.log("sections:", out.sectionsPresent.join(","));
console.log("LP rows:", out.lpRows, "| fill:", JSON.stringify(out.lpFieldFill));
console.log("LP refs:", out.lpRefCount, "| suggestedRefs:", out.suggestedRefCount, "| APA:", out.apaYearPattern, "| bare:", out.bareYearPattern, "| koha:", out.kohaLinks);
console.log("year-floor:", out.yearFloor, "existing:", out.existingRefYears.join(","), "generated:", out.generatedRefYears.join(","), "BELOW:", out.belowFloorYears.join(","));
console.log("refusal HTML/entity leaks:", out.refusalHtmlEntities.length, JSON.stringify(out.refusalHtmlEntities).slice(0, 300));
console.log("transport:", JSON.stringify(out.transportEvents));
