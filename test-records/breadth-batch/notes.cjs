// notes.cjs — write notes.md per run from recorded artifacts + curated findings.
const fs = require("node:fs");
const path = require("node:path");
const RUNS = "/tmp/opencode/breadth/runs";

const curated = {
  "F1-IT101": { verdict: "PASS", notes: [
    "Full mode, no books, near-empty S1. Regenerated 9 sections; 13 LP rows.",
    "Subject-appropriate: computer architecture (Englander), OS (Holmes), DB (Gillenson), computer organization (Keshari) — all fit Intro to Computing.",
    "References 9/13 rows filled; 19 catalog citations, all with Koha links. No invented sections.",
    "M2 model event present. No clarification needed. No 500s.",
  ]},
  "F2-IT101": { verdict: "PASS (with finding)", notes: [
    "Full mode with 3 intro-computing books selected. 13 LP rows, 9 sections regenerated.",
    "FINDING: none of the 3 selected books ('Introduction to computing' cmu1j2t6d, 'Introduction to computer theory' cmu1kbthf, 'Introduction to computing systems' cmtsgcryz) appear in the LP references.",
    "Event evidence: `citation_selection` → '3 instructor-selected catalog book(s) will be prioritized'; then 'Instructor-selected books were prioritized: **0 supported candidate(s), 27 candidate(s) considered**'.",
    "Fail-closed evidence check rejected all 3 selected books; pipeline substituted other computing books. Selection is a priority hint, not a guarantee.",
  ]},
  "F3-IT101-LP": { verdict: "PASS (with finding)", notes: [
    "Segment [learning_plan] only. 34.0s, 5 events, 1 proposal group. Correct scope — only learning_plan changed.",
    "13 LP rows; content/outcomes/activities/assessment/resources/time_frame 12-13/13; references 12/13.",
    "FINDING: 2 reference values are the literal string \"N/A\" (placeholder leakage into submitted cells).",
    "Week 1 references cell is empty.",
  ]},
  "F4-IT101-MULTI": { verdict: "PASS (with finding)", notes: [
    "Segment [learning_plan, course_outcomes, alignment_assessment_tasks]. 46.7s, 5 events, 3 groups — all three requested sections, nothing extra.",
    "14 LP rows; references 11/14; 2 \"N/A\" placeholder refs again.",
    "Multi-section scoping correct.",
  ]},
  "F6-IT101-SEQ1": { verdict: "PASS", notes: [
    "Sequential step 1: segment [learning_plan]. 41.9s, 6 events, 1 group.",
    "14 LP rows with detailed weekly topics; references 12/14; 2 \"N/A\" placeholders.",
  ]},
  "F6-IT101-SEQ2": { verdict: "PASS", notes: [
    "Sequential step 2: segment [suggested_additional_references] after SEQ1. 16.8s, 3 events.",
    "11 references generated, all with Koha catalog links; APA-ish 'Author. Year. Title. Publisher. URL.' format.",
    "Coherent with SEQ1 LP: shared sources (Englander, Parsons) appear in both — sequential dependency honored.",
  ]},
  "F1-RESEARCH": { verdict: "PASS", notes: [
    "Full mode, no books, S5 research methods. 123.0s (longest run), 14 events, 9 sections regenerated.",
    "11 LP rows; references only 6/11 filled; 6 APA (YYYY) formatted refs.",
    "Subject-appropriate: research methods / ethics emphasis per instruction.",
  ]},
  "F2-RESEARCH": { verdict: "FAIL (scope defect)", notes: [
    "Payload mode=full with 2 research books. Result: ONLY suggested_additional_references regenerated (597 chars, REFINE) in 13.5s.",
    "Event: 'Authorized target fixed before generation: Resolve the requested changes within suggested_additional_references'.",
    "DEFECT: full mode + instruction 'Use the selected research methods books as core readings' was silently narrowed to a references-only REFINE by the request-strategy classifier. No clarification card. mode=full is not authoritative when an instruction is present.",
    "Same syllabus, no books (F1-RESEARCH) produced 9 sections — so this is instruction-driven, not fixture-driven.",
  ]},
  "F3-RESEARCH-REF": { verdict: "PASS", notes: [
    "Segment [suggested_additional_references]. 23.8s, 3 events. 8 refs, all with Koha links.",
    "Instruction 'Rewrite ... in APA format' honored; formatting consistent.",
  ]},
  "F5-RESEARCH-EDIT": { verdict: "FAIL (refusal, HTML leak)", notes: [
    "Revision mode, segment [learning_plan], 'Update Week 5 ... add research ethics topic and reference'. Failed in 26.1s, GENERATION_FAILED.",
    "Refusal is CORRECT: invented citation 'Muratovski, G. (2022). Research for designers...' refused — identity could not be resolved to a catalog record.",
    "DEFECT: the week label in the error leaks raw HTML: `Week <p style=\"text-align:left;margin-top:0pt;...\"><span>Weeks 4</span>...6 Hours</p> (row 3)`. Should be stripped to plain text.",
    "requiresClarification=false — a citation-identity refusal gives no actionable clarification card.",
  ]},
  "F2-CAPSTONE": { verdict: "FAIL (scope defect)", notes: [
    "Payload mode=full with 3 capstone books. Result: ONLY suggested_additional_references (1608 chars, 1 group) in 19.4s.",
    "Same defect class as F2-RESEARCH: full mode silently narrowed to references-only by instruction classification ('Build the capstone syllabus around the selected capstone and research guides').",
    "No clarification card.",
  ]},
  "F4-CAPSTONE-MULTI": { verdict: "PASS (with finding)", notes: [
    "Segment [course_outcomes, learning_plan]. 36.9s, 6 events, 2 groups — correct scope.",
    "10 LP rows; references 8/10; 2 \"N/A\" placeholders.",
  ]},
  "F3-CAPSTONE-EXCL": { verdict: "FAIL (exclusive boundary)", notes: [
    "Boundary: segment [learning_plan], exclusiveBooks=true, 5 capstone books. Failed in 27.4s, INVALID_GENERATION.",
    "Repair pass could not resolve 4 unverified citations (Omorog 2020; ACM 2019; Fein et al. 2021; Creswell & Plano Clark 2018) — none had catalog links.",
    "Exclusive mode DID hold: no unselected catalog book was cited. But the run hard-fails with no proposal and requiresClarification=false.",
    "DEFECT: reference-validation failure in exclusive mode yields a bare failed job rather than an actionable clarification.",
  ]},
  "F1-PROGRAMMING": { verdict: "PASS", notes: [
    "Full mode, no books, S6 programming 1. 67.3s, 10 events, 2 groups (learning_plan 122.9KB + refs).",
    "13 LP rows; references 11/13; 26 catalog citations, 24 with Koha links. Weekly labs present per instruction.",
    "Subject-appropriate: DSA / programming sources.",
  ]},
  "F3-PROGRAMMING-COUNT": { verdict: "FAIL (clarification, correct)", notes: [
    "Segment [learning_plan], 2 DSA books, 'Add 2 books to Week 3'. Failed in 2.6s, GENERATION_FAILED with requiresClarification=true.",
    "Message verbatim: 'The request targets course_outline, but the current selection is learning_plan. Select the requested section or widen the selection.'",
    "The scope-mismatch guard fired correctly with a specific, actionable message (rubric pass).",
    "FINDING: classifier mapped 'Week 3' to course_outline despite explicit includeKeys=[learning_plan]. Explicit selection arguably should win or the prompt should name learning_plan.",
  ]},
  "F5-PROGRAMMING-EDIT": { verdict: "FAIL (silent no-op)", notes: [
    "Revision, segment [learning_plan], 'Regenerate the references in Week 4 using APA 7 style'. 22.0s, 10 events, status=done.",
    "DEFECT: proposal group is REFINE:learning_plan with `changes: {\"values\":[]}` — an EMPTY change set. Job reports done, proposal PROPOSED, but applying it changes nothing.",
    "Events show the pipeline detected the shortfall: partial_fulfillment 'Weeks 4-5 ... 3 citations were requested and 1 was matched'; clarification '2 selected books could not be supported ... carried as a question on the proposal'.",
    "DEFECT: that clarification event did NOT propagate — proposal.requiresClarification=false, terminal.requiresClarification=false. UI would show a successful empty proposal with no prompt.",
  ]},
  "F2-NETWORKING": { verdict: "FAIL (citation shortfall)", notes: [
    "Full mode, 2 networking books (packet-tracer + networking fundamentals). Failed in 22.4s, GENERATION_FAILED.",
    "Verbatim: 'Week 1 (5 hrs: 2 Lec, 3 Lab) (row 1): 2 citations were requested but only 0 could be matched to supported catalog or verified non-book evidence... The evidence review recorded: no supported evidence.'",
    "Message specific (week/row/reason) — rubric pass on specificity. requiresClarification=false.",
  ]},
  "F3-NETWORKING-TAG": { verdict: "FAIL (duplicate, correct)", notes: [
    "Filipino: 'Idagdag ang mga napiling libro sa Weeks 5-6 ng Learning Plan.' Segment [learning_plan], 1 packet-tracer book. 10.0s, CONSTRAINT_VIOLATION, requiresClarification=TRUE.",
    "Filipino parsed correctly: scope=learning_plan, weeks 5-6, single selected book.",
    "Verbatim: 'The selected book (Jena, S. R. 2023, Cisco Packet Tracer Implementation...) is already present in the Weeks 5-6 References cell, so no duplicate citation will be added; the existing entry is preserved as-is.'",
    "Duplicate guard works. FINDING: status=failed for a no-op-correct case; should arguably be a no_changes success.",
  ]},
  "F3-NETWORKING-EXCL": { verdict: "FAIL (exclusive, correct)", notes: [
    "Exclusive mode, segment [learning_plan], 1 packet-tracer book, Weeks 5-6. 28.3s, GENERATION_FAILED.",
    "Verbatim: 'Weeks 5-6 ... (row 4): the newly added citation \"Abdulraheem Hamoud Mohammed Almaweri, ... 2026. Routing & Switching. Zenodo...\" was refused because its identity could not be resolved to a catalog record. The instructor-selected books are \"Cisco Packet Tracer...\". No content was changed.'",
    "Exclusive enforcement PASS: model-invented unselected citation refused; zero unselected books cited.",
    "Note: HTML entity `&amp;` leaked into the quoted title.",
  ]},
  "F2-BSCS": { verdict: "BLOCKED (fixture)", notes: [
    "Submit HTTP 400: \"The program chair must configure this program's PO/PI catalog. The program chair must configure the program signatory. Select at least one program outcome.\"",
    "Root cause: imported BSCS syllabus has selectedProgramOutcomes=[] (verified via SELECT). Backend creationContext requires ≥1 PO.",
    "First attempt 401'd at draft-read; retry after cookie refresh hit the 400. Not a pipeline defect — fixture gap.",
  ]},
  "F3-BSCS-REF": { verdict: "BLOCKED (fixture)", notes: [
    "Same 400 as F2-BSCS (PO catalog / signatory / select at least one program outcome).",
  ]},
  "F2-BLIS": { verdict: "BLOCKED (fixture)", notes: [
    "Submit HTTP 400: \"The program chair must configure this program's PO/PI catalog. Select at least one program outcome.\" (no signatory clause).",
    "Root cause: imported BLIS syllabus has selectedProgramOutcomes=[] (verified via SELECT).",
  ]},
  "F1-BLIS-FULL": { verdict: "BLOCKED (fixture)", notes: [
    "Same 400 as F2-BLIS. Full-mode BLIS regeneration never reached the pipeline.",
  ]},
  "F3-BLIS-REF": { verdict: "BLOCKED (fixture)", notes: [
    "Same 400 as F2-BLIS. Partial-fill / year-floor watch could not be exercised.",
  ]},
  "F4-BSCS-MULTI": { verdict: "BLOCKED (fixture)", notes: [
    "Same 400 as F2-BSCS (with signatory clause).",
  ]},
  "FIL-BLIS": { verdict: "BLOCKED (fixture)", notes: [
    "Same 400 as F2-BLIS. Filipino BLIS run could not be exercised.",
  ]},
};

function fmt(run) {
  const dir = path.join(RUNS, run);
  const rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch { return null; } };
  const q = rd("quality.json") || {};
  const t = rd("terminal.json") || {};
  const p = rd("payload.json") || {};
  const c = curated[run] || { verdict: "?", notes: [] };
  const L = [];
  L.push(`# ${run}`);
  L.push("");
  L.push(`**Verdict:** ${c.verdict}`);
  L.push("");
  L.push(`- Mode: \`${p.mode ?? "?"}\`${p.includeKeys ? ` · includeKeys: \`${JSON.stringify(p.includeKeys)}\`` : ""}`);
  L.push(`- Instruction: "${p.instruction ?? "?"}"`);
  L.push(`- Selected books: ${(p.selectedBookIds || []).length} · exclusive: ${p.exclusiveBooks} · revision: ${p.isRevision}`);
  L.push(`- Status: \`${q.status ?? t.stage ?? "?"}\`${q.reasonCode ? ` · reasonCode: \`${q.reasonCode}\`` : ""} · clarification: ${q.requiresClarification ?? t.requiresClarification ?? "?"}`);
  if (q.error) L.push(`- Error (verbatim): ${JSON.stringify(q.error)}`);
  if (t.body && !q.error) L.push(`- Body (verbatim): ${t.body}`);
  if (q.timings) L.push(`- Timings: first event ${q.timings.submitToFirstEventSec}s · terminal ${q.timings.submitToTerminalSec}s · events ${q.timings.eventCount}`);
  if (q.modelEvent) L.push(`- M2 model event: ${q.modelEvent}`);
  if (q.proposalId) L.push(`- Proposal: \`${q.proposalId}\` (${q.proposalStatus}) · groups: ${q.groups.map(g => `${g.op}:${g.target}(${g.len})`).join(", ") || "none"}`);
  if (q.lpRows) L.push(`- LP rows: ${q.lpRows} · fill: ${JSON.stringify(q.lpFieldFill)}`);
  if (q.lpRows) L.push(`- LP refs: ${q.lpRefCount} (Koha links ${q.lpKohaLinks}, literal "N/A" ${q.lpNaRefs})`);
  L.push("");
  L.push("## Findings");
  L.push("");
  for (const n of c.notes) L.push(`- ${n}`);
  L.push("");
  L.push("## Rubric");
  L.push("");
  L.push("| Criterion | Result |");
  L.push("|---|---|");
  const subj = q.lpRows ? "see findings" : "n/a (no LP generated)";
  L.push(`| Subject-appropriateness | ${subj} |`);
  L.push(`| LP row completeness | ${q.lpRows ? `${q.lpFieldFill.references ?? "?"} refs; others see fill map` : "n/a"} |`);
  L.push(`| Formatting (APA/CSPC) | ${q.lpRefCount ? `${q.lpKohaLinks}/${q.lpRefCount} with Koha links` : "n/a"} |`);
  L.push(`| M2 model event | ${q.modelEvent ? "present" : "MISSING"} |`);
  L.push(`| Clarification on partial | ${q.requiresClarification ? "fired" : "not fired"} |`);
  L.push(`| Specific refusal message | ${q.error ? "yes (quoted above)" : "n/a"} |`);
  L.push(`| No 500s | ${["done", "failed"].includes(q.status) ? "yes" : "n/a"} |`);
  L.push(`| Exclusive: zero unselected cited | ${p.exclusiveBooks ? "see findings" : "n/a"} |`);
  L.push("");
  L.push("## Artifacts");
  L.push("");
  const files = fs.readdirSync(dir).sort();
  L.push(files.map(f => `\`${f}\``).join(" · "));
  L.push("");
  fs.writeFileSync(path.join(dir, "notes.md"), L.join("\n"));
}

for (const run of fs.readdirSync(RUNS).sort()) fmt(run);
console.log("wrote notes.md for", fs.readdirSync(RUNS).length, "runs");
