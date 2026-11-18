// Invariant checker for the exploratory fuzz round (§48). TEST-ONLY.
const STRUCTURED_REASON = /^[A-Z][A-Z0-9_]*$/;
const HTML_TAG = /<[a-zA-Z][^>]*>/;
const ENTITY = /&(?:amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-f]+);/i;
const CANNED = /no content changed|no changes (?:were )?made|nothing changed/i;
const SPECIFIC = /week|row|section|book|reference|citation|chapter|unit|module|learning[_ -]?plan|course[_ -]?outline|title|outline|requirement|grading|bibliograph|account|entry|entries|regeneration|syllabus/i;
const VALID_KINDS = new Set(["unsupported_selection"]);
const VALID_REASONS = new Set(["requested_addition_count_unmet"]);
const VALID_OPTIONS = new Set(["exclude", "move_to_additional"]);

function plain(s) {
  return String(s ?? "").replace(/<li[^>]*>/gi, "\n").replace(/<br[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d)).replace(/\s+/g, " ").trim();
}
function lines(s) {
  return plain(s).split(/\n|•|\|/).map(x => x.replace(/^[\s\-*–—]+/, "").trim())
    .filter(x => x.length >= 12);
}
function normTitle(t) { return String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }

function checkInvariants(ctx) {
  const { spec, submit, pollStatuses, terminal, events, proposal, result,
    draftBefore, draftAfterSubmit, draftAtTerminal, transport, allTitles } = ctx;
  const checks = {};
  const defects = [];
  const add = (id, ok, evidence) => {
    checks[id] = { ok, ...(evidence ? { evidence } : {}) };
    if (!ok) defects.push({ invariant: id, evidence });
  };
  const selectedIds = new Set(spec.selectedBookIds || []);
  const selectedTitles = new Set((spec.selectedBooks || []).map(b => normTitle(b.title)));

  // I1 — no HTTP 500 anywhere; terminal reasonCode structured
  const badHttp = [];
  if (submit?.http >= 500) badHttp.push(`submit ${submit.http}`);
  for (const p of pollStatuses || []) if (p >= 500) badHttp.push(`poll ${p}`);
  if (terminal?.http >= 500) badHttp.push(`terminal ${terminal.http}`);
  for (const t of transport || []) if (String(t.event || "").match(/500|502|503|504/)) badHttp.push(`transport ${t.event}`);
  const rc = terminal?.reasonCode;
  const rcOk = terminal?.status !== "failed" || (typeof rc === "string" && STRUCTURED_REASON.test(rc));
  add("I1", badHttp.length === 0 && rcOk, {
    badHttp, reasonCode: rc ?? null, reasonCodeStructured: rcOk,
    status: terminal?.status ?? null,
  });

  // I2 — failure messages: specific, plain text, no canned lies
  const fails = [];
  if (terminal?.status === "failed" && terminal.error) fails.push({ source: "terminal.error", text: terminal.error });
  for (const e of events || []) if (e.type === "failed") fails.push({ source: "event:failed", text: e.message });
  const i2 = [];
  for (const f of fails) {
    const text = String(f.text ?? "");
    const html = HTML_TAG.test(text) ? text.match(HTML_TAG)[0] : null;
    const ent = ENTITY.test(text) ? text.match(ENTITY)[0] : null;
    const canned = CANNED.test(text) && !(events || []).some(e =>
      e.type === "no_changes" || /no changes|no content changed|zero[- ]delta|diff (?:gate|check)/i.test(String(e.message || "")));
    const specific = SPECIFIC.test(text) || (spec.selectedBooks || []).some(b => text.includes(b.title));
    if (html || ent || canned || !specific) {
      i2.push({ source: f.source, text: text.slice(0, 700), html, ent, cannedLie: canned, specific });
    }
  }
  const specificity = { weekRowBook: 0, sectionOnly: 0, generic: 0 };
  for (const f of fails) {
    const text = String(f.text ?? "");
    if (/week|row|book|citation|reference|bibliograph|chapter|entry|entries|\bWeeks?\b|\d+\s*\(row/i.test(text) ||
        (spec.selectedBooks || []).some(b => text.includes(b.title))) specificity.weekRowBook++;
    else if (/section|learning[_ ]plan|course[_ ]outline|grading|requirement|suggested_additional|assessment|outcome|syllabus/i.test(text)) specificity.sectionOnly++;
    else specificity.generic++;
  }
  add("I2", i2.length === 0 && specificity.generic === 0, i2.length ? { findings: i2, specificity } : { messagesChecked: fails.length, allClean: true, specificity });

  // I3 — clarifications: flag true + valid enum kind
  const i3 = [];
  const clar = proposal?.clarification ?? result?.clarification ?? null;
  if (clar) {
    if (!VALID_KINDS.has(clar.kind)) i3.push(`unknown clarification kind: ${JSON.stringify(clar.kind)}`);
    if (clar.reason && !VALID_REASONS.has(clar.reason)) i3.push(`unknown reason: ${JSON.stringify(clar.reason)}`);
    for (const o of clar.options || []) if (!VALID_OPTIONS.has(o)) i3.push(`unknown option: ${JSON.stringify(o)}`);
    if (!terminal?.requiresClarification) i3.push("structured clarification exists but terminal.requiresClarification=false");
  }
  const hasPrompt = Boolean(terminal?.clarificationPrompt || (events || []).some(e => e.type === "clarification"));
  if ((terminal?.requiresClarification || hasPrompt) && !clar) {
    // Strict I3: every clarification must carry a valid enum kind from the
    // shared schema. Prompt-only clarifications have requiresClarification=true
    // but NO structured Clarification object / kind. Record them explicitly;
    // annotate the pre-existing §43 scope-conflict design so it is not confused
    // with a newly invented kind.
    const p = String(terminal?.clarificationPrompt || "");
    const knownDesign = /targets .* but the current selection is |but you chose a full/i.test(p);
    i3.push(`prompt-only clarification: requiresClarification=true but no structured kind from shared schema (knownDesign=${knownDesign}). Prompt: ${p.slice(0,260)}`);
  }
  add("I3", i3.length === 0, i3.length ? i3 : {
    requiresClarification: Boolean(terminal?.requiresClarification),
    clarificationKind: clar?.kind ?? null,
    clarificationPrompt: terminal?.clarificationPrompt ?? null,
  });

  // I4 — proposal invariants
  const i4 = [];
  let proposalChecked = false;
  if (proposal && proposal.proposalId) {
    proposalChecked = true;
    const knownKeys = new Set(Object.keys(draftBefore?.contents || {}));
    const groups = proposal.groups || [];
    if (!groups.length) i4.push("proposal has zero groups");
    for (const g of groups) {
      if (!knownKeys.has(g.targetSection)) i4.push(`group ${g.id} targets unknown template key: ${g.targetSection}`);
      const changes = g.changes;
      if (Array.isArray(changes) && changes.length && typeof changes[0] === "object") {
        const curRows = Array.isArray(draftBefore?.contents?.[g.targetSection]) ? draftBefore.contents[g.targetSection] : [];
        for (let ci = 0; ci < changes.length; ci++) {
          const ch = changes[ci];
          const cur = (ch._rowId && curRows.find(r => r?._rowId === ch._rowId)) || curRows[ci] || {};
          const legitReplace = /^(REGENERATE|REPLACE)$/.test(g.operation || "") &&
            /rewrite|regenerate|update|isulat muli|i-update|gumawa/i.test(spec.instruction || "");
          const removeRefs = /remove.*referen|tanggalin.*sanggunian/i.test(spec.instruction || "");
          for (const [field, newVal] of Object.entries(ch)) {
            if (field.startsWith("_")) continue;
            const oldVal = cur[field];
            if (typeof oldVal !== "string" || !oldVal.trim() || typeof newVal !== "string") continue;
            if (field === "references" && removeRefs) continue;
            if (plain(newVal).includes(plain(oldVal))) continue;
            const oldLines = lines(oldVal);
            const newText = plain(newVal);
            const dropped = oldLines.filter(l => !newText.includes(l));
            if (dropped.length && !legitReplace) {
              i4.push(`content preservation: ${g.targetSection} row ${ci + 1} field ${field} dropped pre-existing line(s): ${JSON.stringify(dropped.slice(0,3))} (operation=${g.operation})`);
            }
          }
        }
      }
      if (Array.isArray(changes) && changes.length && typeof changes[0] === "string") {
        const cur = Array.isArray(draftBefore?.contents?.[g.targetSection]) ? draftBefore.contents[g.targetSection].map(x => plain(typeof x === "string" ? x : JSON.stringify(x))) : [];
        const legitReplace = /rewrite|regenerate|isulat muli/i.test(spec.instruction || "");
        if (!legitReplace) for (const old of cur) {
          if (old.length >= 14 && !changes.some(v => plain(v).includes(old))) {
            i4.push(`content preservation: ${g.targetSection} pre-existing value dropped: ${JSON.stringify(old.slice(0,220))}`);
          }
        }
      }
    }
    // exclusive ON: no unselected catalog book bound as a citation anywhere in the proposal.
    // Whole-title word-boundary matching inside citation-bearing fields only (avoids
    // false hits from generic phrases in prose, e.g. "information technology").
    if (spec.exclusiveBooks) {
      const citationStrings = [];
      const collect = (o, key) => {
        if (Array.isArray(o)) { for (const v of o) collect(v, key); return; }
        if (o && typeof o === "object") { for (const [k, v] of Object.entries(o)) collect(v, k); return; }
        if (typeof o === "string" && /reference|citation|bibliograph|reading|source|book|title/i.test(key || "")) citationStrings.push(o);
      };
      for (const g of groups) collect(g.changes, "changes"), collect(g.metadata, "metadata");
      const blob = plain(citationStrings.join("\n"));
      const hits = [];
      for (const b of allTitles || []) {
        const t = normTitle(b.title);
        if (t.length < 14 || selectedTitles.has(t)) continue;
        const re = new RegExp(`(?<![a-z0-9])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`);
        if (re.test(blob)) hits.push({ id: b.id, title: b.title });
      }
      if (hits.length) i4.push(`exclusiveBooks=true but a citation-bearing field binds unselected catalog book(s): ${JSON.stringify(hits.slice(0,8))}`);
      const citedIds = new Set();
      for (const g of groups) for (const ch of (Array.isArray(g.changes) ? g.changes : [])) {
        for (const v of Object.values(ch || {})) if (typeof v === "string") for (const m of v.matchAll(/cm[a-z0-9]{20,}/g)) citedIds.add(m[0]);
      }
      for (const id of citedIds) if (!selectedIds.has(id)) i4.push(`exclusiveBooks=true but proposal embeds unselected book id ${id}`);
    }
  }
  // citation_passthrough events only bind selected books
  for (const e of events || []) {
    if (/passthrough/i.test(`${e.type} ${e.message}`)) {
      const m = String(e.message).match(/cm[a-z0-9]{20,}/g) || [];
      for (const id of m) if (!selectedIds.has(id)) i4.push(`citation_passthrough event binds unselected book ${id}: ${e.message}`);
      for (const b of spec.selectedBooks || []) { /* selected bound — fine */ }
    }
  }
  add("I4", i4.length === 0, { proposalChecked, groups: proposal?.groups?.length ?? 0, findings: i4.length ? i4 : "none" });

  // I5 — M2 model event present
  const modelEvents = (events || []).filter(e => e.type === "model");
  add("I5", modelEvents.length > 0, { count: modelEvents.length, first: modelEvents[0]?.message ?? null });

  // I6 — draft state sanity: submit does not mutate draft; no applies
  const sig = (d) => JSON.stringify({ updatedAt: d?.updatedAt ?? null, contents: d?.contents ?? null });
  const before = sig(draftBefore), afterSubmit = sig(draftAfterSubmit), atTerminal = sig(draftAtTerminal);
  const i6 = [];
  if (draftAfterSubmit && before !== afterSubmit) i6.push("draft contents/updatedAt changed between pre-submit GET and post-submit GET");
  if (draftAtTerminal && before !== atTerminal) i6.push("draft contents/updatedAt changed by terminal (unexpected apply/mutation)");
  if (!draftAfterSubmit || !draftAtTerminal) i6.push("missing draft snapshot(s) — cannot verify I6");
  add("I6", i6.length === 0, i6.length ? i6 : {
    updatedAtBefore: draftBefore?.updatedAt ?? null,
    updatedAtAfterSubmit: draftAfterSubmit?.updatedAt ?? null,
    updatedAtAtTerminal: draftAtTerminal?.updatedAt ?? null,
  });

  const pass = Object.values(checks).every(c => c.ok);
  return { checks, defects, pass, proposalChecked };
}

module.exports = { checkInvariants, plain, normTitle };
