"use strict";

// Replay archived prompt text unchanged through the copilot API. No proposal is applied.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { isDeepStrictEqual: same } = require("node:util");
const repo = path.resolve(__dirname, "../..");
const api = process.env.QA_API_ROOT || "http://localhost:5000";
const output = process.env.QA_OUTPUT || path.join(repo, "test-results", "ai-archived-prompts-" + new Date().toISOString().replaceAll(":", "-"));
const concurrency = Number(process.env.QA_CONCURRENCY || 12);
const sourceId = process.env.QA_SOURCE_ID || "cmv71gjm70000odseln26thpy";
const replayFrom = process.env.QA_REPLAY_FROM;
const cqi = "continuous_quality_improvement_measures";
const rubric = "course_assessment_measures";
const aliases = { opaque_matrix: "learning_plan", course_assessment_measures_rubrics: rubric,
  // Renamed by later templates; the prompt text is still replayed verbatim.
  course_outline_and_timeframe: "course_outline",
  constructive_alignment_matrix_course_outcomes: "course_outcomes_alignment" };
const catalog = JSON.parse(fs.readFileSync(path.join(repo, "test-results/ai-testing/catalog.json")));
const cases = [];
let cookie, signingIn, source;
const startedAt = new Date().toISOString();
let active = 0, peakActive = 0;
const results = [];
const fixtures = new Map();
const hash = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const escape = value => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

async function signIn() {
  signingIn ??= (async () => {
    const response = await fetch(api + "/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify({ email: "qa-instructor@cspc.edu.ph", password: "QAPassword123!" }) });
    if (!response.ok) throw new Error("QA sign-in failed: " + response.status);
    cookie = response.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  })();
  try { await signingIn; } finally { signingIn = null; }
}

async function request(endpoint, body, method = body === undefined ? "GET" : "POST") {
  for (let attempt = 0; attempt < 4; attempt++) {
    let response;
    try {
      response = await fetch(api + endpoint, { method, headers: { "content-type": "application/json", cookie, origin: "http://localhost:3000" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(60000) });
    } catch (error) {
      // A lost POST response can hide a submitted generation. Do not duplicate it.
      if (method !== "GET" || attempt === 3) throw new Error(error.message + ": " + (error.cause?.code || "transport error"));
      await new Promise(resolve => setTimeout(resolve, 3000));
      continue;
    }
    if (response.status === 401) { await signIn(); continue; }
    const data = await response.json();
    if (!response.ok) throw new Error("HTTP " + response.status + ": " + JSON.stringify(data).slice(0, 1200));
    return data;
  }
  throw new Error("Authentication or transport retries exhausted for " + endpoint);
}

function save() {
  const report = { startedAt, recordedAt: new Date().toISOString(), replayOf: replayFrom || null, endpoint: api + "/api/v1/ai/generate-syllabus", executionType: "Live model", concurrency, peakActive, total: cases.length, completed: results.length, proposalsApplied: 0, results: [...results].sort((a, b) => a.id.localeCompare(b.id)), limitations: ["Prompt text is unchanged. Historical input fixtures are reused where available; reconstructed fixtures and context differences are disclosed per case.", "Generated proposals are not automatically a pass: generic checks verify proposal scope and preservation, not every natural-language requirement.", "No browser acceptance/rejection or document export is exercised by this API replay."] };
  fs.writeFileSync(path.join(output, "results.json"), JSON.stringify(report, null, 2));
  const counts = results.reduce((all, row) => (all[row.outcome] = (all[row.outcome] || 0) + 1, all), {});
  const cards = report.results.map(row => '<details><summary><strong>' + escape(row.id + " · " + row.originalId) + '</strong> · ' + escape(row.outcome) + '</summary><h3>Original prompt</h3><p class="message">' + escape(row.instruction) + '</p><p>Fixture: ' + escape(row.fixtureNote) + '</p><p>' + escape(row.message) + '</p><h3>Checks and actual model output</h3><pre>' + escape(JSON.stringify(row, null, 2)) + '</pre></details>').join("");
  fs.writeFileSync(path.join(output, "report.html"), '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>All archived prompts · Live replay</title><style>body{font:15px/1.55 system-ui;background:#f4f7fa;color:#17212b;max-width:1120px;margin:38px auto;padding:0 24px}header,section,details{background:white;border:1px solid #d7e0e8;border-radius:12px;padding:20px;margin:16px 0}summary{cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#101a25;color:#eef3f8;padding:16px;max-height:500px;overflow:auto}.message{white-space:pre-wrap}h1{font-size:30px}</style></head><body><header><h1>All archived prompts · Live replay</h1><p>' + results.length + '/' + cases.length + ' cases recorded · concurrency ' + concurrency + ' · actual configured model through the copilot API.</p><p>Each distinct archived prompt is replayed verbatim. A returned proposal is not claimed as proof that every instruction was followed. Inspect the output and fixture notes.</p><pre>' + escape(JSON.stringify(counts, null, 2)) + '</pre></header>' + cards + '</body></html>');
}

function normalizeArchivedFixture(structure, contents) {
  // An archive predates the current template: loops gained columns and whole
  // tables. Missing required cells become empty strings (the same shape an empty
  // authored cell has) so the fixture can be saved and reworked by the engines.
  const { getEditableContentFields } = require("../src/modules/templates/structure/field-helpers");
  for (const loop of structure?.loops ?? []) {
    if (!Array.isArray(contents[loop.name])) contents[loop.name] = [];
    const fields = getEditableContentFields(loop.fields ?? []);
    for (const row of contents[loop.name]) {
      if (!row || typeof row !== "object") continue;
      for (const field of fields) if (row[field.name] === undefined || row[field.name] === null) row[field.name] = "";
    }
  }
}

function legacyFixture(item, contents) {
  const notes = ["Reconstructed historical context on current CCS template and source course; course/term settings remain current."];
  const longDescriptor = "Students evaluate computing research evidence, identify clearly supported literature gaps, document traceable sources & explain the rationale for each methodological choice using observable evidence from the reviewed studies rather than relying on vague statements.";
  if (item.originalId.startsWith("GS")) {
    if (["GS01", "GS03"].includes(item.originalId)) contents[cqi] = "<h3>Evidence review</h3><p>Introduction unchanged.</p><p>" + longDescriptor + "</p><ul><li>Preserve this item.</li></ul>";
    if (item.originalId === "GS02") contents.suggested_additional_references = "<h3>Evidence review</h3><p>Introduction unchanged.</p><p>" + longDescriptor + "</p><ul><li>Preserve this item.</li></ul>";
    if (["GS05", "GS06"].includes(item.originalId)) contents[cqi] = "<h3>Earlier paragraph</h3><p>Repeated descriptor</p><h3>Later paragraph</h3><p>Repeated descriptor</p>";
    if (item.originalId === "GS09") contents[cqi] = "<h3>Evidence inventory</h3><ul><li>Review the research evidence.</li></ul><h3>Tools</h3><ul><li>Reference manager.</li></ul>";
    if (item.originalId === "GS03") contents.learning_plan[0].desired_learning_outcomes = "<p>Introduction unchanged.</p><p>" + longDescriptor + "</p>";
  } else {
    contents[cqi] = "<p>Attendance policy unchanged.</p><p>Consultation: Friday</p>";
    if (contents.learning_plan?.[0]) contents.learning_plan[0].content_area = "Orientation and Python basics";
    if (contents.constructive_alignment_matrix_course_outcomes?.length >= 2) {
      contents.constructive_alignment_matrix_course_outcomes[0].course_outcome = "CO1: Explain introductory Python programming concepts.";
      contents.constructive_alignment_matrix_course_outcomes[1].course_outcome = "CO2: Design basic data management solutions using Python functions.";
    }
    notes.push("Python prompts now run with current source-course/17-week context; context-specific clarification/rejection is retained, not silently treated as an equivalent historical success.");
  }
  return notes.join(" ");
}

async function prepare() {
  const seen = new Map();
  const selectedIds = process.env.QA_ORIGINAL_IDS?.split(",");
  const replay = replayFrom ? JSON.parse(fs.readFileSync(path.resolve(repo, replayFrom))) : null;
  const replayIds = process.env.QA_REPLAY_IDS?.split(",");
  const input = replay ? replay.results.filter(row => !replayIds || replayIds.includes(row.id)).map(row => ({
    id: row.originalId, prompt: row.instruction, evidence: row.historicalEvidence, outcome: row.outcome, expected: row.expected,
    raw: row, origin: "main", run: row.sourceRun, replayCaseId: row.id,
  })) : catalog.cases;
  for (const item of input) {
    // Rebuild the replay from original evidence, not from an earlier replay's fixtures.
    if (!replay && item.raw.historicalEvidence) continue;
    if (selectedIds && !selectedIds.includes(item.id)) continue;
    const prompt = item.prompt?.trim();
    if (!prompt) continue;
    let identity = prompt;
    const previous = seen.get(prompt);
    const explicitKeys = record => record.keys || (record.key ? [record.key] : null);
    const currentKeys = explicitKeys(item.raw)?.map(key => aliases[key] || key).sort();
    const previousKeys = previous && explicitKeys(previous.raw)?.map(key => aliases[key] || key).sort();
    if (previousKeys && currentKeys && !same(previousKeys, currentKeys)) identity += "\nTARGETS:" + JSON.stringify(currentKeys);
    if (seen.has(identity)) { seen.get(identity).historicalEvidence.push(...item.evidence); continue; }
    const entry = { id: item.replayCaseId || "P" + String(seen.size + 1).padStart(3, "0"), originalId: item.id, instruction: prompt, historicalEvidence: [...item.evidence], previousRecordedOutcome: item.outcome, previousExpected: item.expected, raw: item.raw, origin: item.origin, run: item.run };
    seen.set(identity, entry);
  }
  const imported = JSON.parse(fs.readFileSync(path.join(repo, ".worktrees/program-standard-fields/test-results/imported-rubric-experiments/scenario-results.json"))).original;
  for (const item of seen.values()) {
    let contents = structuredClone(source.contents);
    const archive = path.join(repo, "test-results/ai-testing/archive", item.origin, item.run, "baseline.json");
    if (replay) {
      const directory = path.join(repo, "test-results", item.run);
      const fixtureFile = fs.readdirSync(directory).filter(name => name.startsWith("fixture-") && name.endsWith(".json"))
        .map(name => JSON.parse(fs.readFileSync(path.join(directory, name))))
        .find(fixture => fixture.id === item.raw.fixtureId);
      if (!fixtureFile) throw new Error("Original fixture is missing for " + item.id);
      contents = structuredClone(fixtureFile.contents);
      item.fixtureNote = "Same archived fixture content as " + item.id + ", seeded into a new QA draft. " + item.raw.fixtureNote;
    } else if (fs.existsSync(archive)) {
      const before = JSON.parse(fs.readFileSync(archive)).contents;
      for (const [key, value] of Object.entries(before)) if (key in contents && !key.startsWith("_")) contents[key] = structuredClone(value);
      item.fixtureNote = "Archived baseline content on a fresh draft using the current CCS template and current settings.";
    } else if (item.originalId.startsWith("IR") || item.originalId === "GS10") {
      contents[rubric] = imported.contents.course_assessment_measures_rubrics;
      item.fixtureNote = "Original imported rubric HTML preserved; legacy rubric key mapped to the current template field.";
    } else if (item.origin === "program-standard-fields") item.fixtureNote = legacyFixture(item, contents);
    else item.fixtureNote = "Current source-course fixture; historical browser prompt replayed unchanged.";
    const rawKeys = item.raw.keys || [item.raw.key || item.raw.section || rubric];
    // A fixture archived under an older template can lack variables the current
    // template requires. Fill those from the source draft; archived values win.
    for (const key of Object.keys(source.contents ?? {})) {
      if (!(key in contents) && !key.startsWith("_")) contents[key] = structuredClone(source.contents[key]);
    }
    normalizeArchivedFixture(source.template.structure, contents);
    item.keys = [...new Set(rawKeys.map(key => aliases[key] || key).filter(key => key in contents))];
    if (!item.keys.length) item.keys = [rubric];
    const fingerprint = hash(contents);
    if (!fixtures.has(fingerprint)) {
      let created;
      for (let attempt = 0; attempt < 8 && !created; attempt += 1) {
        const year = crypto.randomInt(5000, 9500);
        try {
          created = await request("/api/v1/syllabus/draft", { courseId: source.courseId, curriculumId: source.curriculumId, templateId: source.template.id, academicYear: `${year}-${year + 1}`, semester: source.semester, yearLevel: source.yearLevel, selectedProgramOutcomeIds: source.selectedProgramOutcomeIds, choiceSelections: source.choiceSelections });
        } catch (error) {
          // An interrupted earlier run can already own that random year.
          if (attempt < 7 && /HTTP 409/.test(error.message)) continue;
          throw error;
        }
      }
      const draft = created.resources;
      if (!draft?.id) throw new Error("QA draft creation did not return a resource ID");
      let baseline = await request("/api/v1/syllabus/" + draft.id);
      if (baseline.template.id !== source.template.id) {
        if (process.env.QA_ALLOW_TEMPLATE_DRIFT !== "1") throw new Error("Current settings selected a different template; inspect before replay.");
        item.templateDrift = { source: source.template.id, selected: baseline.template.id };
      }
      await request("/api/v1/syllabus/" + draft.id, { contents, expectedUpdatedAt: baseline.updatedAt }, "PATCH");
      baseline = await request("/api/v1/syllabus/" + draft.id);
      fixtures.set(fingerprint, baseline);
      fs.writeFileSync(path.join(output, "fixture-" + fingerprint.slice(0, 16) + ".json"), JSON.stringify(baseline, null, 2));
    }
    item.fixture = fixtures.get(fingerprint);
    cases.push(item);
  }
  if (!cases.length || replayIds && cases.length !== replayIds.length) throw new Error("The requested replay cases were not all found; inspect QA_REPLAY_IDS.");
  fs.writeFileSync(path.join(output, "manifest.json"), JSON.stringify(cases.map(({ raw, fixture, ...item }) => ({ ...item, fixtureId: fixture.id })), null, 2));
}

async function run(item) {
  active++; peakActive = Math.max(peakActive, active);
  const start = Date.now();
  const row = { id: item.id, originalId: item.originalId, instruction: item.instruction, keys: item.keys, fixtureId: item.fixture.id, fixtureNote: item.fixtureNote, historicalEvidence: item.historicalEvidence, previousRecordedOutcome: item.previousRecordedOutcome, previousExpected: item.previousExpected, expected: item.previousExpected, checks: {} };
  try {
    const baseline = item.fixture;
    const accepted = await request("/api/v1/ai/generate-syllabus", { syllabusId: baseline.id, mode: "segment", includeKeys: item.keys, contextSections: Object.fromEntries(Object.entries(baseline.contents).filter(([key]) => !item.keys.includes(key))), currentContents: baseline.contents, instruction: item.instruction, withBookLookup: true, standardsRevision: baseline.standardsRevision, baseUpdatedAt: baseline.updatedAt, requestId: crypto.randomUUID() });
    row.jobId = accepted.jobId;
    if (!row.jobId) throw new Error("No server job ID returned");
    do {
      row.job = await request("/api/v1/ai/generate-syllabus/" + row.jobId);
      if (["done", "failed"].includes(row.job.status)) break;
      await new Promise(resolve => setTimeout(resolve, 3000));
    } while (Date.now() - start < 15 * 60000);
    const job = row.job, proposal = job.proposal || job.result?.proposal;
    if (job.requiresClarification || job.result?.requiresClarification || proposal?.requiresClarification) row.outcome = "clarification-returned";
    else if (job.status === "failed") row.outcome = "server-rejected-or-failed";
    else if (job.status === "done") {
      const changes = job.result?.suggestion || {};
      row.checks.hasValidatedServerProposal = Boolean(proposal?.proposalId && proposal.groups?.length && !proposal.validationErrors?.length);
      row.checks.proposalTargetsWithinScope = proposal?.groups?.every(group => item.keys.includes(group.targetSection)) || false;
      row.checks.untargetedSuggestionsUnchanged = Object.entries(changes).filter(([key]) => !item.keys.includes(key)).every(([key, value]) => same(value, baseline.contents[key]));
      row.outcome = Object.values(row.checks).every(Boolean) ? "generated-needs-content-review" : "proposal-contract-check-failed";
    } else row.outcome = "polling-deadline";
    row.message = job.error || job.clarificationPrompt || job.result?.clarificationPrompt || proposal?.clarificationPrompt || "Proposal returned. Inspect the actual output against the original prompt; not applied.";
  } catch (error) { row.outcome = "request-or-harness-error"; row.message = error.message; }
  finally {
    row.seconds = Number(((Date.now() - start) / 1000).toFixed(1));
    active--; results.push(row); save();
    console.log(JSON.stringify({ id: row.id, originalId: row.originalId, outcome: row.outcome, completed: results.length, total: cases.length, message: row.message.slice(0, 140) }));
  }
}

async function main() {
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 40) throw new Error("QA_CONCURRENCY must be 1–40");
  fs.mkdirSync(output, { recursive: true });
  await signIn(); source = await request("/api/v1/syllabus/" + sourceId);
  await prepare(); save();
  console.log(JSON.stringify({ event: "launch", total: cases.length, fixtures: fixtures.size, concurrency, report: path.join(output, "report.html") }));
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, cases.length) }, async () => { while (cursor < cases.length) await run(cases[cursor++]); }));
  const persistence = [];
  for (const fixture of fixtures.values()) {
    const current = await request("/api/v1/syllabus/" + fixture.id);
    persistence.push({ fixtureId: fixture.id, contentsUnchanged: same(current.contents, fixture.contents), versionUnchanged: current.updatedAt === fixture.updatedAt });
  }
  const currentSource = await request("/api/v1/syllabus/" + sourceId);
  fs.writeFileSync(path.join(output, "persistence-check.json"), JSON.stringify({ fixtures: persistence, sourceContentsUnchanged: same(currentSource.contents, source.contents), sourceVersionUnchanged: currentSource.updatedAt === source.updatedAt }, null, 2));
  console.log(JSON.stringify({ event: "complete", completed: results.length, total: cases.length, report: path.join(output, "report.html") }));
}
main().catch(error => { console.error(error.stack); process.exitCode = 1; });
