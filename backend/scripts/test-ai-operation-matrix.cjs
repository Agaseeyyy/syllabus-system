"use strict";

// Actual panel API calls; saves proposals/reports but never accepts a proposal.
// Run: node scripts/test-ai-operation-matrix.cjs
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const parse5 = require("parse5");

const root = process.env.QA_API_ROOT || "http://localhost:5000";
const output = path.resolve(__dirname, process.env.QA_OUTPUT || "../../test-results/ai-operation-matrix");
const sourceId = "cmv71gjm70000odseln26thpy";
const cqi = "continuous_quality_improvement_measures";
const plan = "learning_plan";
const outline = "course_outline_and_timeframe";
const rubric = "course_assessment_measures";
const results = [];
let cookie;
let baseline;
let source;
let startedAt;
let active = 0;
let peakActive = 0;

function text(node) {
  return node.nodeName === "#text" ? node.value : (node.childNodes ?? []).map(text).join(" ");
}
function nodes(node, tag) {
  return [node.nodeName === tag ? node : null, ...(node.childNodes ?? []).flatMap(child => nodes(child, tag))].filter(Boolean);
}
function tables(value) { return nodes(parse5.parseFragment(String(value)), "table"); }
function normalized(value) { return text(parse5.parseFragment(String(value))).replace(/\s+/gu, " ").trim(); }
function unchanged(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function mergedContents(job) { return { ...baseline.contents, ...job.result?.suggestion }; }
function preservationChecks(id, next) {
  const checks = {};
  if (["06", "07"].includes(id)) {
    const allowed = id === "06" ? ["assessment_tasks"] : ["assessment_tasks", "resources_materials"];
    checks.otherCellsAndRowsIdentical = baseline.contents[plan].every((row, index) => Object.entries(row).every(([key, value]) =>
      index === 0 && allowed.includes(key) || unchanged(next[plan][index]?.[key], value)));
  }
  if (["08", "09", "10", "11"].includes(id)) {
    const rows = next[outline];
    const retained = id === "08" ? rows.slice(0, -1) : id === "09" ? rows.slice(1) : id === "10" ? rows : rows.slice(-1).concat(rows.slice(0, -1));
    checks.retainedRowsIdentical = unchanged(retained, id === "10" ? baseline.contents[outline].slice(1) : baseline.contents[outline]);
  }
  if (["14", "15", "16", "17", "18", "19", "21", "22", "23"].includes(id)) {
    const rawTables = html => nodes(parse5.parseFragment(html, { sourceCodeLocationInfo: true }), "table")
      .map(node => html.slice(node.sourceCodeLocation.startOffset, node.sourceCodeLocation.endOffset));
    const before = rawTables(baseline.contents[rubric]);
    const after = rawTables(next[rubric]);
    const selected = ["15", "16", "17"].includes(id) ? 3 : 2;
    checks.otherTablesByteIdentical = before.length === after.length && before.every((html, index) => index === selected || html === after[index]);
  }
  return checks;
}

const scenarios = [
  { id: "01", operation: "Replace scalar text", keys: [cqi], instruction: 'In Continuous Quality Improvement Measures, replace only the first numbered statement with "The instructor reviews assessment results after every major assessment." Keep the other nine statements unchanged.', check: next => normalized(next[cqi]).includes("The instructor reviews assessment results after every major assessment.") },
  { id: "02", operation: "Append scalar paragraph", keys: [cqi], instruction: 'Append a separate final paragraph to Continuous Quality Improvement Measures: "A monthly review meeting will document corrective actions." Preserve all existing statements.', check: next => normalized(next[cqi]).includes("A monthly review meeting will document corrective actions.") },
  { id: "03", operation: "Delete scalar sentence", keys: [cqi], instruction: "Remove only statement 2 about students scoring below 60% and CARE Week from Continuous Quality Improvement Measures. Keep every other statement verbatim; do not replace the deleted statement with new content.", check: next => !normalized(next[cqi]).includes("Students scoring below 60%") },
  { id: "04", operation: "Format scalar phrase", keys: [cqi], instruction: 'Make only the phrase "anonymous feedback" bold in Continuous Quality Improvement Measures. Keep all wording and all statements unchanged.', check: next => /<(strong|b)\b[^>]*>anonymous feedback<\/(strong|b)>/i.test(next[cqi]) },
  { id: "05", operation: "Convert numbered text to bullet list", keys: [cqi], instruction: "Convert the ten numbered Continuous Quality Improvement Measures into an HTML bulleted list. Preserve the exact wording and order of all ten measures, removing only their numeric prefixes.", check: next => /<ul\b/i.test(next[cqi]) && nodes(parse5.parseFragment(next[cqi]), "li").length === 10 },
  { id: "06", operation: "Edit one regular table cell", keys: [plan], instruction: 'In Learning Plan row 1 only, append "Exit ticket" to Assessment Tasks. Keep every other cell and row unchanged.', check: next => String(next[plan][0].assessment_tasks).includes("Exit ticket") },
  { id: "07", operation: "Edit multiple regular table cells", keys: [plan], instruction: 'In Learning Plan row 1, append "Exit ticket" to Assessment Tasks and "Research worksheet" to Resources/Materials. Keep all other cells and rows unchanged.', check: next => String(next[plan][0].assessment_tasks).includes("Exit ticket") && String(next[plan][0].resources_materials).includes("Research worksheet") },
  { id: "08", operation: "Append regular table row", keys: [outline], instruction: 'Append one final Course Outline and Timeframe row with Week "Week 20" and Topic "Research dissemination workshop". Preserve all existing rows and cells.', check: next => next[outline].length === baseline.contents[outline].length + 1 && normalized(next[outline].at(-1).learning_content).includes("Research dissemination workshop") },
  { id: "09", operation: "Insert regular table row at position", keys: [outline], instruction: 'Insert a new Course Outline and Timeframe row before the first existing row. Set Week to "Week 0" and Topic to "Diagnostic readiness review". Preserve every existing row and its content.', check: next => next[outline].length === baseline.contents[outline].length + 1 && normalized(next[outline][0].learning_content).includes("Diagnostic readiness review") },
  { id: "10", operation: "Delete regular table row", keys: [outline], instruction: "Delete only the first Course Outline and Timeframe row, Course Orientation / Introduction to Computing. Keep every remaining row unchanged and in its original order.", check: next => next[outline].length === baseline.contents[outline].length - 1 && !next[outline].some(row => row._rowId === baseline.contents[outline][0]._rowId) },
  { id: "11", operation: "Move regular table row", keys: [outline], instruction: "Move the first Course Outline and Timeframe row to the end of that table. Keep every cell value, row identity, and all other rows unchanged.", check: next => next[outline].length === baseline.contents[outline].length && next[outline].at(-1)._rowId === baseline.contents[outline][0]._rowId },
  { id: "12", operation: "Add regular table column", keys: [outline], instruction: 'Add a new editable "Notes" column to the Course Outline and Timeframe table and leave its values empty. Preserve all existing columns, rows, and contents.', check: next => next[outline].every(row => Object.keys(row).some(key => /notes/i.test(key))) },
  { id: "13", operation: "Delete regular table column", keys: [outline], instruction: "Remove only the Week column from the Course Outline and Timeframe table. Preserve all Topic cells and the order of all rows.", check: next => next[outline].every(row => !("week_range" in row)) },
  { id: "14", operation: "Append embedded-table criterion", keys: [rubric], instruction: "Add Timeliness as the last criterion in the PROJECT rubric only, with descriptors for the existing 20, 15, 10, 5 rating levels. Preserve all existing criteria, score placeholders, and other three rubrics.", check: next => tables(next[rubric]).length === 4 && nodes(tables(next[rubric])[2], "tr").length === nodes(tables(baseline.contents[rubric])[2], "tr").length + 1 && text(tables(next[rubric])[2]).includes("Timeliness") },
  { id: "15", operation: "Edit embedded-table descriptor", keys: [rubric], instruction: 'In the Finals oral-defense rubric, replace only the 20-point descriptor for Integrated research rationale with "Presents a coherent research rationale supported by current scholarly evidence." Preserve all other cells, rows, headings, and tables.', check: next => normalized(next[rubric]).includes("Presents a coherent research rationale supported by current scholarly evidence.") },
  { id: "16", operation: "Delete embedded-table criterion", keys: [rubric], instruction: "Delete only the Integrated research rationale criterion row from the Finals oral-defense rubric. Preserve all other rows, headers, and the other three tables.", check: next => nodes(tables(next[rubric])[3], "tr").length === nodes(tables(baseline.contents[rubric])[3], "tr").length - 1 },
  { id: "17", operation: "Move embedded-table criterion", keys: [rubric], instruction: "Move the first Finals oral-defense criterion, Integrated research rationale, to the last criterion position in that rubric. Preserve every criterion and descriptor, score cell, rating level, and all other tables.", check: next => text(nodes(tables(next[rubric])[3], "tr").at(-1)).includes("Integrated research rationale") },
  { id: "18", operation: "Merge embedded-table cells", keys: [rubric], instruction: 'In the Project rubric numeric header row only, merge the adjacent 20 and 15 header cells into one cell spanning two columns, displaying "20 / 15". Keep the four descriptor columns below, all criterion text, and the other tables unchanged.', check: next => nodes(tables(next[rubric])[2], "th").some(cell => cell.attrs.some(attr => attr.name === "colspan" && attr.value === "2") && text(cell).includes("20 / 15")) },
  { id: "19", operation: "Split embedded-table merged header", keys: [rubric], instruction: "In the Project rubric only, split the merged Rating header into four separate unmerged header cells. Preserve the numeric row 20, 15, 10, 5 and all criteria, descriptors, score cells, and other tables.", check: next => !nodes(tables(next[rubric])[2], "tr")[0].childNodes.some(cell => cell.attrs?.some(attr => attr.name === "colspan" && Number(attr.value) > 1)) },
  { id: "20", operation: "Combine multi-table and cross-section edits", keys: [rubric, cqi], instruction: 'Add Timeliness as a new final criterion to each of the four Course Assessment Measures rubrics, preserving their existing rating scales and all existing cells. Also append this final sentence to Continuous Quality Improvement Measures: "Timeliness criteria will be reviewed each semester." Keep all other sections unchanged.', check: next => tables(next[rubric]).every(table => text(table).includes("Timeliness")) && normalized(next[cqi]).includes("Timeliness criteria will be reviewed each semester.") },
];

if (process.env.QA_EXTRA_OPERATIONS === "1") {
  const width = value => nodes(tables(value)[2], "tr")[0].childNodes.filter(node => ["th", "td"].includes(node.nodeName)).reduce((sum, cell) => sum + Number(cell.attrs.find(attr => attr.name === "colspan")?.value ?? 1), 0);
  scenarios.push(
    { id: "21", operation: "Insert embedded column", keys: [rubric], instruction: 'In the Project rubric only, add one new final column after Score. Label its top header "Evidence" and put "Recorded evidence" in its criterion rows. Preserve all existing cells, merged headers, rating levels and the other three tables.', check: next => width(next[rubric]) === width(baseline.contents[rubric]) + 1 && text(tables(next[rubric])[2]).includes("Recorded evidence") },
    { id: "22", operation: "Delete embedded column", keys: [rubric], instruction: 'In the Project rubric only, delete the entire Score column. Preserve every criterion, all four rating columns and every other table.', check: next => width(next[rubric]) === width(baseline.contents[rubric]) - 1 },
    { id: "23", operation: "Move embedded column", keys: [rubric], instruction: 'In the Project rubric only, move the Score column before Criteria. Preserve every cell value, all merged cells and the other three tables.', check: next => text(nodes(tables(next[rubric])[2], "tr")[0].childNodes.find(node => ["th", "td"].includes(node.nodeName))) === "Score" },
    { id: "26", operation: "Reject a computing topic outside the configured term", keys: [outline], instruction: 'Append one final Course Outline and Timeframe row with Week "Week 20" and Topic "Computing portfolio workshop". Preserve every existing row and cell.', check: () => false },
  );
}

if (process.env.QA_VALID_CONTROLS === "1") {
  const append = scenarios.find(scenario => scenario.id === "08");
  append.instruction = 'Append one final Course Outline and Timeframe row with Week "Week 17" and Topic "Computing portfolio workshop". Preserve every existing row and cell.';
  append.check = next => next[outline].length === baseline.contents[outline].length + 1 && normalized(next[outline].at(-1).learning_content).includes("Computing portfolio workshop");
  const insert = scenarios.find(scenario => scenario.id === "09");
  insert.instruction = 'Insert a new Course Outline and Timeframe row before the first existing row. Set Week to "Week 1" and Topic to "Computing readiness review". Preserve every existing row and cell.';
  insert.check = next => next[outline].length === baseline.contents[outline].length + 1 && normalized(next[outline][0].learning_content).includes("Computing readiness review");
}
if (process.env.QA_CASES) {
  const selected = new Set(process.env.QA_CASES.split(","));
  for (let index = scenarios.length - 1; index >= 0; index--) if (!selected.has(scenarios[index].id)) scenarios.splice(index, 1);
}

async function request(endpoint, data) {
  const response = await fetch(root + endpoint, {
    method: data === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", cookie, origin: "http://localhost:3000" },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }), signal: AbortSignal.timeout(60000),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${JSON.stringify(body).slice(0, 1800)}`);
  return body;
}
function saveReport() {
  const report = { startedAt, finishedAt: new Date().toISOString(), endpoint: root + "/api/v1/ai/generate-syllabus", sourceId, draftId: baseline?.id, templateId: baseline?.template.id, concurrency: 20, peakActive, proposalsApplied: 0, completed: results.length, total: scenarios.length, results: [...results].sort((a, b) => a.id.localeCompare(b.id)) };
  fs.writeFileSync(path.join(output, "results.json"), JSON.stringify(report, null, 2));
  const escape = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const counts = Object.fromEntries([...new Set(results.map(row => row.outcome))].map(outcome => [outcome, results.filter(row => row.outcome === outcome).length]));
  fs.writeFileSync(path.join(output, "report.html"), '<!doctype html><meta charset="utf-8"><title>Actual SAM API operations</title><style>body{font:15px system-ui;max-width:1200px;margin:40px auto;padding:0 20px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;text-align:left;padding:10px}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f2f2f2;padding:16px}article{border-top:1px solid #aaa;margin-top:30px}small{color:#555}</style><h1>Actual SAM API operation tests</h1><p>Actual DB-configured model; the same generate/poll endpoints as the copilot panel. All selected scenarios launched concurrently. No proposals accepted. Backend generation only: this run does not test frontend rendering or acceptance.</p><p>QA draft: '+escape(baseline?.id)+' · completed '+results.length+'/'+scenarios.length+' · peak active '+peakActive+'</p><pre>'+escape(JSON.stringify(counts,null,2))+'</pre><table><tr><th>ID</th><th>Operation</th><th>Outcome</th><th>Seconds</th><th>Message</th></tr>'+report.results.map(row=>'<tr><td><a href="#case-'+row.id+'">'+row.id+'</a></td><td>'+escape(row.operation)+'</td><td>'+escape(row.outcome)+'</td><td>'+row.seconds+'</td><td>'+escape(row.message)+'</td></tr>').join('')+'</table>'+report.results.map(row=>'<article id="case-'+row.id+'"><h2>'+row.id+' — '+escape(row.operation)+'</h2><p>'+escape(row.instruction)+'</p><pre>'+escape(JSON.stringify(row.checks,null,2))+'</pre><details><summary>Actual model result / proposal / events</summary><pre>'+escape(JSON.stringify(row.job ?? row.error,null,2))+'</pre></details></article>').join(''));
}

async function run(scenario) {
  active++;
  peakActive = Math.max(peakActive, active);
  const start = Date.now();
  let job;
  let jobId;
  try {
    const accepted = await request("/api/v1/ai/generate-syllabus", {
      syllabusId: baseline.id, mode: "segment", includeKeys: scenario.keys,
      contextSections: Object.fromEntries(Object.entries(baseline.contents).filter(([key]) => !scenario.keys.includes(key))),
      currentContents: baseline.contents, instruction: scenario.instruction, withBookLookup: true,
      standardsRevision: baseline.standardsRevision, baseUpdatedAt: baseline.updatedAt, requestId: crypto.randomUUID(),
    });
    jobId = accepted.jobId;
    if (!jobId) throw new Error("API accepted request without a job ID");
    while (Date.now() - start < 8 * 60 * 1000) {
      job = await request("/api/v1/ai/generate-syllabus/" + jobId);
      if (["done", "failed"].includes(job.status)) break;
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    if (!["done", "failed"].includes(job.status)) throw new Error("Client stopped polling after 8 minutes; job may still be running.");
    const proposal = job.proposal ?? job.result?.proposal;
    const clarification = job.requiresClarification || job.result?.requiresClarification || proposal?.requiresClarification;
    const checks = {};
    let outcome;
    if (clarification) outcome = "clarification";
    else if (job.status === "failed") outcome = "failed";
    else {
      checks.hasServerProposal = Boolean(proposal?.proposalId && proposal.groups?.length);
      checks.proposalValidated = checks.hasServerProposal && !(proposal.validationErrors?.length);
      const next = mergedContents(job);
      checks.requestedChangePresent = Boolean(scenario.check(next));
      Object.assign(checks, preservationChecks(scenario.id, next));
      checks.untargetedSectionsUnchanged = Object.keys(next).filter(key => !scenario.keys.includes(key)).every(key => unchanged(next[key], baseline.contents[key]));
      checks.proposalTargetsWithinScope = proposal?.groups?.every(group => scenario.keys.includes(group.targetSection)) ?? false;
      outcome = Object.values(checks).every(Boolean) ? "generated-and-checked" : "generated-but-check-failed";
    }
    const message = job.error ?? job.clarificationPrompt ?? job.result?.clarificationPrompt ?? proposal?.clarificationPrompt ?? "Validated proposal returned; requested output predicate checked. Not applied.";
    results.push({ id: scenario.id, operation: scenario.operation, instruction: scenario.instruction, keys: scenario.keys, jobId, seconds: Number(((Date.now()-start)/1000).toFixed(1)), outcome, message, checks, job });
  } catch (error) {
    results.push({ id: scenario.id, operation: scenario.operation, instruction: scenario.instruction, keys: scenario.keys, jobId, seconds: Number(((Date.now()-start)/1000).toFixed(1)), outcome: "request-or-harness-error", message: error.message, error: error.stack, job });
  } finally {
    active--;
    saveReport();
    const result = results.at(-1);
    console.log(JSON.stringify({ id: result.id, operation: result.operation, outcome: result.outcome, seconds: result.seconds, completed: results.length, message: result.message.slice(0,220) }));
  }
}

async function main() {
  fs.mkdirSync(output, { recursive: true });
  startedAt = new Date().toISOString();
  const login = await fetch(root + "/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify({ email: "qa-instructor@cspc.edu.ph", password: "QAPassword123!" }) });
  if (!login.ok) throw new Error("QA sign-in failed: " + login.status);
  cookie = login.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  source = await request("/api/v1/syllabus/" + sourceId);
  const year = crypto.randomInt(2400, 4800);
  const created = await request("/api/v1/syllabus/draft", { courseId: source.courseId, curriculumId: source.curriculumId, templateId: source.template.id, academicYear: `${year}-${year+1}`, semester: source.semester, yearLevel: source.yearLevel, selectedProgramOutcomeIds: source.selectedProgramOutcomeIds, selectedProgramOutcomes: source.selectedProgramOutcomes, choiceSelections: source.choiceSelections });
  const draft = created.resources;
  if (!draft?.id) throw new Error("QA draft creation did not return a resource ID");
  baseline = await request("/api/v1/syllabus/" + draft.id);
  if (baseline.template.id !== source.template.id) throw new Error("The default template differs from the QA source; inspect mappings before testing.");
  const saved = await fetch(root + "/api/v1/syllabus/" + baseline.id, { method: "PATCH", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ contents: source.contents, expectedUpdatedAt: baseline.updatedAt }), signal: AbortSignal.timeout(60000) });
  if (!saved.ok) throw new Error("Could not seed isolated QA content: " + (await saved.text()).slice(0,1500));
  baseline = await request("/api/v1/syllabus/" + baseline.id);
  fs.writeFileSync(path.join(output, "baseline.json"), JSON.stringify(baseline, null, 2));
  saveReport();
  console.log(JSON.stringify({ event: "launch", scenarios: scenarios.length, concurrency: 20, draftId: baseline.id, templateId: baseline.template.id, report: path.join(output,"report.html") }));
  await Promise.allSettled(scenarios.map(run));
  const after = await request("/api/v1/syllabus/" + baseline.id);
  const sourceAfter = await request("/api/v1/syllabus/" + sourceId);
  const persistence = { draftContentsUnchanged: unchanged(after.contents, baseline.contents), draftVersionUnchanged: after.updatedAt === baseline.updatedAt, sourceContentsUnchanged: unchanged(sourceAfter.contents, source.contents), sourceVersionUnchanged: sourceAfter.updatedAt === source.updatedAt };
  fs.writeFileSync(path.join(output,"persistence-check.json"),JSON.stringify(persistence,null,2));
  console.log(JSON.stringify({ event: "complete", completed: results.length, outcomes: results.reduce((counts,row)=>(counts[row.outcome]=(counts[row.outcome]??0)+1,counts),{}), persistence }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
