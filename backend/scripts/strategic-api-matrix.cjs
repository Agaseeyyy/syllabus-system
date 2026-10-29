"use strict";
// Concurrent strategic matrix: one disposable draft per scenario, direct API
// generation, no apply. Saves the full proposals and a compact validation
// summary for manual content review.

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const API = process.env.API_ROOT || "http://localhost:5004";
const EMAIL = process.env.QA_EMAIL || "qa-instructor@cspc.edu.ph";
if (!process.env.QA_PASSWORD) throw new Error("QA_PASSWORD is required.");
const PASSWORD = process.env.QA_PASSWORD;
const CONCURRENCY = Number(process.env.CONCURRENCY || 3);
const TERM_WEEKS = Number(process.env.TERM_WEEKS || 19);
const RUN_ID = new Date().toISOString().replace(/[:.]/g, "-");
const OUT_DIR = path.resolve(__dirname, "../../.ai-test-research", `strategic-matrix-${RUN_ID}`);

const SOURCES = {
  // Generation resolves the course placement and requires the signed-in
  // instructor to be named on it, so every source must sit on a placement the
  // QA account belongs to. Same template, different course.
  modern: "cmvoyf7nu0000ryse4tv23ho3",
  old: "cmvkovwet000108sex5dbirga",
  sample: "cmvgpuebp0004atseopgz56es",
};

let cookie = "";
async function signIn() {
  const response = await fetch(`${API}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!response.ok) throw new Error(`sign-in failed ${response.status}: ${(await response.text()).slice(0, 300)}`);
  cookie = response.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
}

async function request(endpoint, body, method = body === undefined ? "GET" : "POST") {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(API + endpoint, {
      method,
      headers: { "content-type": "application/json", cookie, origin: "http://localhost:3000" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = response.headers.getSetCookie?.() ?? [];
    if (setCookies.length) cookie = setCookies.map(value => value.split(";")[0]).join("; ");
    const payload = await response.json().catch(() => ({}));
    if (response.status === 401 && attempt === 0) { await signIn(); continue; }
    if (!response.ok) {
      const error = new Error(`HTTP ${response.status}: ${JSON.stringify(payload).slice(0, 1200)}`);
      error.status = response.status;
      throw error;
    }
    return payload;
  }
  throw new Error("Request did not settle.");
}

function planSection(structure) {
  return (structure?.loops ?? []).find(loop => loop.semantic?.confirmed && loop.semantic?.role === "learning_plan") ?? null;
}

function outlineSection(structure) {
  return (structure?.loops ?? []).find(loop => loop.semantic?.confirmed && loop.semantic?.role === "course_outline") ?? null;
}

function sectionFields(structure, key) {
  const entry = [...(structure?.loops ?? []), ...(structure?.variables ?? [])].find(item => item.name === key);
  return entry?.fields?.map(field => field.name) ?? null;
}

function plain(value) {
  return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
}

function parseWeeks(value) {
  const text = plain(value);
  const match = text.match(/\bweeks?\s*(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?/i);
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : start;
  return Number.isInteger(start) && Number.isInteger(end) ? { start, end } : null;
}

function compareSection(before, after, fields) {
  const result = { preserved: 0, filled: 0, rewritten: 0, removed: 0, added: 0, examples: [] };
  if (Array.isArray(before) || Array.isArray(after)) {
    const from = Array.isArray(before) ? before : [];
    const to = Array.isArray(after) ? after : [];
    const names = fields ?? [...new Set([...from, ...to].flatMap(row => Object.keys(row ?? {}).filter(key => !key.startsWith("_"))))];
    if (to.length < from.length) result.removed = from.length - to.length;
    if (to.length > from.length) result.added = to.length - from.length;
    for (let index = 0; index < Math.max(from.length, to.length); index += 1) {
      const oldRow = from[index] ?? {};
      const newRow = to[index] ?? {};
      for (const field of names) {
        const was = plain(oldRow[field]);
        const now = plain(newRow[field]);
        if (!was && now) result.filled += 1;
        else if (was && was !== now) {
          result.rewritten += 1;
          if (result.examples.length < 4) result.examples.push(`${index}.${field}: "${was.slice(0, 50)}" -> "${now.slice(0, 50)}"`);
        } else if (was) result.preserved += 1;
      }
    }
    return result;
  }
  const was = plain(before);
  const now = plain(after);
  if (!was && now) result.filled = 1;
  else if (was && was !== now) { result.rewritten = 1; result.examples.push(`"${was.slice(0, 60)}" -> "${now.slice(0, 60)}"`); }
  else if (was) result.preserved = 1;
  if (was && !now) result.removed = 1;
  if (!was && now) result.filled = 1;
  return result;
}

function checkPlan(after, structure) {
  const plan = planSection(structure);
  const outline = outlineSection(structure);
  const findings = [];
  if (!plan) return findings;
  const rows = after?.[plan.name];
  if (!Array.isArray(rows) || rows.length === 0) return ["plan missing or empty"];
  const weekField = (plan.fields ?? []).find(field => field.semantic?.role === "week_range")?.name
    ?? (plan.fields ?? []).find(field => /week|time_frame|duration/i.test(field.name))?.name;
  if (!weekField) return ["no week field"];
  let previous = 0;
  const careWeeks = new Set();
  for (const row of rows) {
    const span = parseWeeks(row?.[weekField]);
    if (!span) { findings.push(`unparseable week at row ${rows.indexOf(row)}`); continue; }
    if (span.start !== previous + 1) findings.push(`gap/overlap at week ${span.start}`);
    previous = span.end;
    const text = Object.values(row ?? {}).map(plain).join(" ");
    if (/\bcare\s*week\b/i.test(text)) careWeeks.add(span.end);
  }
  if (previous > TERM_WEEKS) findings.push(`term overflow: ${previous} > ${TERM_WEEKS}`);
  if (previous < TERM_WEEKS) findings.push(`term short: ${previous} < ${TERM_WEEKS}`);
  if (outline && Array.isArray(after?.[outline.name])) {
    const outlineRows = after[outline.name];
    if (outlineRows.length !== rows.length) findings.push(`outline rows ${outlineRows.length} != plan ${rows.length}`);
    else {
      const outlineWeek = (outline.fields ?? []).find(field => field.semantic?.role === "week_range")?.name
        ?? (outline.fields ?? []).find(field => /week|time_frame|duration/i.test(field.name))?.name;
      for (let index = 0; index < rows.length; index += 1) {
        const a = parseWeeks(rows[index]?.[weekField]);
        const b = outlineWeek ? parseWeeks(outlineRows[index]?.[outlineWeek]) : null;
        if (a && b && (a.start !== b.start || a.end !== b.end)) findings.push(`outline mismatch at row ${index}`);
      }
    }
  }
  return findings;
}

function checkGrading(after, structure) {
  const grading = (structure?.loops ?? []).find(loop => loop.semantic?.confirmed && loop.semantic?.role === "grading_system");
  if (!grading || !Array.isArray(after?.[grading.name])) return [];
  const percentageField = (grading.fields ?? []).find(field => field.semantic?.role === "grading_percentage")?.name
    ?? (grading.fields ?? []).find(field => /percent/i.test(field.name))?.name;
  const criteriaField = (grading.fields ?? []).find(field => field.semantic?.role === "grading_criteria")?.name
    ?? (grading.fields ?? []).find(field => /criteria/i.test(field.name))?.name;
  if (!percentageField) return ["no percentage field"];
  const values = after[grading.name]
    .filter(row => !criteriaField || !/^total$/i.test(plain(row?.[criteriaField])))
    .map(row => Number(String(row?.[percentageField] ?? "").replace(/[^0-9.]/g, "")))
    .filter(Number.isFinite);
  const sum = values.reduce((total, value) => total + value, 0);
  return Math.abs(sum - 100) < 0.01 ? [] : [`grading percentages sum to ${sum}`];
}

function checkOutcomes(after, structure) {
  const outcomes = (structure?.loops ?? []).find(loop => loop.semantic?.confirmed && loop.semantic?.role === "course_outcomes");
  if (!outcomes || !Array.isArray(after?.[outcomes.name])) return [];
  const codeField = (outcomes.fields ?? []).find(field => field.semantic?.role === "outcome_code")?.name
    ?? (outcomes.fields ?? []).find(field => /code/i.test(field.name))?.name;
  if (!codeField) return [];
  const codes = after[outcomes.name].map(row => String(row?.[codeField] ?? "").trim()).filter(Boolean);
  const duplicates = codes.filter((code, index) => codes.indexOf(code) !== index);
  return duplicates.length ? [`duplicate outcome codes: ${[...new Set(duplicates)].join(", ")}`] : [];
}

function checkReferences(after) {
  const findings = [];
  for (const [key, value] of Object.entries(after ?? {})) {
    if (typeof value !== "string" || !/reference/i.test(key)) continue;
    const years = [...value.matchAll(/\b(?:19|20)\d{2}\b/g)].map(match => Number(match[0]));
    findings.push(`${key}: ${years.length} year markers${years.length ? `, ${Math.min(...years)}-${Math.max(...years)}` : ""}`);
  }
  return findings;
}

const SCENARIOS = [
  {
    id: "outcomes-refine-one", source: "modern", section: "course_outcomes", useSourceDraft: true,
    instruction: "Rewrite only the first course outcome and its indicator so the outcome is measurable and student-centered. Keep every other course outcome row and field unchanged.",
  },
  {
    id: "outcomes-append-two", source: "modern", section: "course_outcomes", useSourceDraft: true,
    instruction: "Add two new course outcomes about secure server-side development and deployment. Preserve all five existing outcomes exactly.",
  },
  {
    id: "outline-refine-one", source: "modern", section: "course_outline", useSourceDraft: true,
    instruction: "Update the topic of the second Course Outline row so it matches the corresponding learning plan row. Change only that row and preserve every other outline row.",
  },
  {
    id: "alignment-append-two", source: "modern", section: "alignment_summary_assessment",
    instruction: "Add two summary assessment tasks aligned with CO1 and CO2 to the alignment table. Preserve every existing row and all other sections.",
  },
  {
    id: "plan-refine-one", source: "modern", section: "learning_plan",
    instruction: "Rewrite only the teaching and learning activities and assessment tasks for the Weeks 8-9 row. Preserve its week, topic, outcomes, resources, references, and every other row.",
  },
  {
    id: "plan-regenerate-obe", source: "modern", section: "learning_plan", useSourceDraft: true,
    instruction: "Align the entire learning plan content with OBE principles. Keep the same weeks and CARE weeks. Do not add or remove weeks.",
  },
  {
    id: "requirements-fill-already-filled", source: "modern", section: "course_requirements", useSourceDraft: true,
    instruction: "Fill the empty time frame for the first course requirement. Do not change any other cell or section.",
    expect: "reject",
  },
  {
    id: "requirements-append-one", source: "modern", section: "course_requirements", useSourceDraft: true,
    instruction: "Add one new course requirement row for a final project demonstration with grading period Final Term and time frame October to December. Preserve both existing rows exactly.",
  },
  {
    id: "requirements-refine-one", source: "modern", section: "course_requirements", useSourceDraft: true,
    instruction: "Rewrite only the project tasks text for the Midterm requirement so it names the deliverables and grading evidence precisely. Preserve the grading period, time frame, and the other requirement row.",
  },
  {
    id: "no-op-scoped", source: "modern", section: "learning_plan", useSourceDraft: true,
    instruction: "Do not change anything in the learning plan.",
    expect: "noChanges",
  },
  {
    id: "plan-regenerate-explicit", source: "modern", section: "learning_plan", useSourceDraft: true,
    instruction: "Regenerate the entire Learning Plan section so its content aligns with OBE principles. Keep the same weeks and CARE weeks. Do not add or remove weeks.",
  },
  {
    id: "grading-criteria-refine", source: "modern", section: "grading_system",
    instruction: "Rewrite only the three grading criteria labels so they are clearer and more descriptive. Keep the TOTAL row, every percentage, and all other content unchanged.",
  },
  {
    id: "grading-weights", source: "modern", section: "grading_system",
    instruction: "Add one grading criterion named Participation worth 10% and reduce the Project weight by 10 points so the total stays 100%. Preserve all other content.",
    expect: "reject",
  },
  {
    id: "references-append", source: "modern", section: "suggested_additional_references", useSourceDraft: true,
    instruction: "Add three recent, catalog-verified references for this course's subject. Preserve every existing reference.",
    bookLookup: true,
  },
  {
    id: "rubric-append", source: "modern", section: "course_assessment_measures", useSourceDraft: true,
    instruction: "Append one new rubric criterion named Maintainability with Excellent, Good, Satisfactory, and Needs Improvement descriptors to the Final Project rubric. Preserve the existing rubric content.",
  },
  {
    id: "rubric-append-numeric", source: "modern", section: "course_assessment_measures", useSourceDraft: true,
    instruction: "Append one new rubric criterion named Maintainability to the Final Project rubric, using the rubric's existing numeric rating columns. Preserve the existing rubric content.",
  },
  {
    id: "cqi-regenerate", source: "modern", section: "continuous_quality_improvement_measures",
    instruction: "Improve the continuous quality improvement measures for clarity and specificity. Preserve the section's intent and all other sections.",
  },
  {
    id: "grading-computation", source: "modern", section: "grading_computation", useSourceDraft: true,
    instruction: "Rewrite the grading computation explanation so it matches the grading weights in the table. Preserve the table and all other sections.",
    expect: "reject",
  },
  {
    id: "mixed-append-reference", source: "modern", sections: ["course_requirements", "suggested_additional_references"], useSourceDraft: true,
    instruction: "Add one new course requirement for a final project demonstration, including its grading period and time frame. Add one verified reference about web development. Preserve every other section.",
    bookLookup: true,
  },
  {
    id: "no-op", source: "modern", mode: "full", sections: [], useSourceDraft: true,
    instruction: "Do not change anything. The syllabus is complete and correct.",
    expect: "noChanges",
    bookLookup: false,
  },
  {
    id: "invalid-out-of-term", source: "modern", section: "learning_plan", useSourceDraft: true,
    instruction: "Move the final learning plan topic to Week 25.",
    expect: "reject",
  },
  {
    id: "old-plan-refine", source: "old", section: "teaching_learning_matrix", useSourceDraft: true,
    instruction: "Rewrite only the learning objectives for the Weeks 5-9 row to be more measurable. Preserve its duration, contents, activities, assessments, and every other row.",
  },
  {
    id: "ita315-outline-topic-change", source: "sample", section: "course_outline", useSourceDraft: true,
    instruction: "Rewrite only the Weeks 2 - 3 learning content in the Course Outline so it explicitly connects research paradigms to their methodological, ontological, and epistemological assumptions. Preserve every other outline row and field.",
  },
  {
    id: "ita315-plan-topic-change", source: "sample", section: "learning_plan", useSourceDraft: true,
    instruction: "Rewrite only the Weeks 2 - 3 desired learning outcomes and content area in the Learning Plan so they connect research paradigms to their methodological, ontological, and epistemological assumptions. Preserve every other plan row and field.",
  },
  {
    id: "ita315-outline-syncs-plan", source: "sample", section: "course_outline", useSourceDraft: true,
    instruction: "Rewrite the Weeks 2 - 3 learning content in the Course Outline to connect research paradigms to their methodology, and update the corresponding Weeks 2 - 3 Learning Plan content area so the two sections match. Preserve all other rows.",
  },
  {
    id: "ita315-both-selected-sync", source: "sample", sections: ["course_outline", "learning_plan"], useSourceDraft: true,
    instruction: "Rewrite the Weeks 2 - 3 learning content in the Course Outline and the matching Weeks 2 - 3 content area in the Learning Plan so both describe research paradigms and their methodological, ontological, and epistemological assumptions. Preserve all other rows and fields.",
  },
  {
    id: "references-refresh", source: "modern", section: "suggested_additional_references", useSourceDraft: true,
    instruction: "Replace the suggested additional references with three recent, catalog-verified references about secure web application development. Keep the same citation style.",
    bookLookup: true,
    expect: "reject",
  },
  {
    id: "references-replace-ten", source: "modern", section: "suggested_additional_references", useSourceDraft: true,
    instruction: "Replace the suggested additional references with ten recent, catalog-verified references about web development. Keep the same citation style.",
    bookLookup: true,
    expectReferenceCount: 10,
  },
];

async function createDraft(source) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const year = crypto.randomInt(3000, 9000);
    try {
      const created = await request("/api/v1/syllabus/draft", {
        courseId: source.courseId,
        curriculumId: source.curriculumId,
        templateId: source.template.id,
        academicYear: `${year}-${year + 1}`,
        semester: source.semester,
        yearLevel: source.yearLevel,
        selectedProgramOutcomeIds: source.selectedProgramOutcomeIds,
        selectedProgramOutcomes: source.selectedProgramOutcomes,
        choiceSelections: source.choiceSelections,
      });
      return created?.resources?.id ?? created?.id;
    } catch (error) {
      if (error.status !== 409 || attempt === 9) throw error;
    }
  }
  throw new Error("draft creation failed");
}

async function prepare(scenario, sources) {
  const source = sources[scenario.source];
  if (scenario.useSourceDraft) {
    const draft = await request(`/api/v1/syllabus/${source.id}`);
    return { draft, source, draftId: draft.id };
  }
  const draftId = await createDraft(source);
  let draft = await request(`/api/v1/syllabus/${draftId}`);
  const contents = { ...structuredClone(draft.contents ?? {}), ...structuredClone(source.contents ?? {}) };
  delete contents._revisionMeta;
  scenario.mutate?.(contents);
  await request(`/api/v1/syllabus/${draftId}`, { contents, expectedUpdatedAt: draft.updatedAt }, "PATCH");
  draft = await request(`/api/v1/syllabus/${draftId}`);
  return { draft, source, draftId };
}

async function waitForJob(jobId, timeoutMs = 10 * 60 * 1000) {
  const started = Date.now();
  for (;;) {
    const job = await request(`/api/v1/ai/generate-syllabus/${jobId}`);
    if (["done", "failed"].includes(job.status)) return job;
    if (Date.now() - started > timeoutMs) return { ...job, status: "timeout" };
    await new Promise(resolve => setTimeout(resolve, 2500));
  }
}

function validate(scenario, job, baseline, structure) {
  const after = job.result?.suggestion ?? {};
  const includeKeys = scenario.sections ?? (scenario.section ? [scenario.section] : []);
  const groups = job.result?.proposal?.groups ?? job.proposal?.groups ?? [];
  const groupSummary = groups.map(group => ({
    section: group.targetSection,
    operation: group.operation,
    authMode: group.authorization?.mode ?? null,
    rows: Array.isArray(group.changes) ? group.changes.length : null,
  }));
  const leaked = [];
  for (const [key, value] of Object.entries(after)) {
    if (includeKeys.length > 0 && !includeKeys.includes(key)) {
      if (JSON.stringify(value) !== JSON.stringify(baseline[key])) leaked.push(key);
    }
  }
  const comparison = {};
  if (Object.keys(after).length > 0) {
    for (const key of includeKeys) {
      comparison[key] = compareSection(baseline[key], after[key], sectionFields(structure, key));
    }
  }
  const invariants = [];
  if (includeKeys.includes("learning_plan") && Object.keys(after).length > 0) {
    invariants.push(...checkPlan(after, structure));
    invariants.push(...checkOutcomes(after, structure));
  }
  if (includeKeys.includes("grading_system")) invariants.push(...checkGrading(after, structure));
  const expectedReject = scenario.expect === "reject";
  const notes = checkReferences(after);
  const referenceCountIssues = [];
  if (scenario.expectReferenceCount) {
    for (const [key, value] of Object.entries(after)) {
      if (typeof value !== "string" || !/reference/i.test(key)) continue;
      const count = new Set([...value.matchAll(/https?:\/\/[^\s<"]+/g)].map(match => match[0])).size;
      if (count !== scenario.expectReferenceCount) referenceCountIssues.push(`${key}: requested ${scenario.expectReferenceCount} references, returned ${count} links`);
    }
  }
  if (expectedReject && job.error) notes.push(`refusal: ${String(job.error).slice(0, 240)}`);
  const flags = [...referenceCountIssues];
  if (job.status !== "done" && !expectedReject) flags.push(`status ${job.status}`);
  if (leaked.length) flags.push(`changed outside scope: ${leaked.join(",")}`);
  if (invariants.length) flags.push(`invariants: ${invariants.join(" | ")}`);
  if (scenario.expect === "noChanges") {
    if (groups.length || job.result?.suggestion && Object.keys(job.result.suggestion).length) flags.push("expected no changes but proposal/suggestion present");
  } else if (expectedReject) {
    if (groups.length) flags.push("expected rejection but proposal present");
  } else if (!groups.length) flags.push("no proposal groups");
  if (["outcomes-refine-one", "outline-refine-one", "plan-refine-one", "old-plan-refine"].some(id => id === scenario.id)) {
    for (const [key, result] of Object.entries(comparison)) {
      if (result.rewritten > 2) flags.push(`rewrote ${result.rewritten} cells in ${key}`);
    }
  }
  if (scenario.id === "grading-weights") {
    const grading = comparison.grading_system;
    if (grading && grading.rewritten > 4) flags.push(`rewrote ${grading.rewritten} grading cells`);
  }
  if (["requirements-fill-already-filled"].includes(scenario.id)) {
    for (const [key, result] of Object.entries(comparison)) {
      if (key.includes("requirements") && result.rewritten > 0) flags.push(`fill changed ${result.rewritten} non-empty requirement cells`);
    }
  }
  if (["outcomes-append-two", "alignment-append-two", "references-append", "rubric-append", "mixed-append-reference"].includes(scenario.id)) {
    for (const [key, result] of Object.entries(comparison)) {
      if (result.rewritten === 0) continue;
      const beforeValue = baseline[key];
      const afterValue = after[key];
      if (typeof beforeValue === "string" && typeof afterValue === "string" && afterValue.startsWith(beforeValue)) continue;
      flags.push(`append rewrote ${result.rewritten} existing cells in ${key}`);
    }
  }
  const verdict = flags.length === 0 ? "PASS" : (job.status === "done" || expectedReject ? "REVIEW" : "FAIL");
  return { verdict, flags, comparison, leaked, invariants, notes, groups: groupSummary, after };
}

async function runScenario(scenario, sources) {
  const started = Date.now();
  let prepared;
  try {
    prepared = await prepare(scenario, sources);
    const includeKeys = scenario.sections ?? (scenario.section ? [scenario.section] : []);
    const body = {
      syllabusId: prepared.draft.id,
      mode: scenario.mode ?? "segment",
      includeKeys: includeKeys.length ? includeKeys : undefined,
      currentContents: prepared.draft.contents,
      instruction: scenario.instruction,
      withBookLookup: Boolean(scenario.bookLookup),
      standardsRevision: prepared.draft.standardsSnapshot?.revision,
      baseUpdatedAt: prepared.draft.updatedAt,
      requestId: crypto.randomUUID(),
    };
    const generation = await request("/api/v1/ai/generate-syllabus", body);
    const job = await waitForJob(generation.jobId);
    const validation = validate(scenario, job, prepared.draft.contents, prepared.source.template.structure);
    return {
      ...scenario,
      draftId: prepared.draftId,
      seconds: ((Date.now() - started) / 1000).toFixed(1),
      status: job.status,
      error: job.error ?? null,
      clarification: job.requiresClarification ?? job.result?.requiresClarification ?? false,
      groups: validation.groups,
      comparison: validation.comparison,
      leaked: validation.leaked,
      invariants: validation.invariants,
      notes: validation.notes,
      flags: validation.flags,
      verdict: validation.verdict,
      noChanges: Boolean(job.result?.noChanges),
      linkedUpdate: job.result?.linkedUpdate?.targetSection ?? null,
      proposalId: job.result?.proposal?.proposalId ?? job.proposal?.proposalId ?? null,
      job,
      baseline: Object.fromEntries(includeKeys.map(key => [key, prepared.draft.contents?.[key]])),
    };
  } catch (error) {
    return {
      ...scenario,
      draftId: prepared?.draftId ?? null,
      seconds: ((Date.now() - started) / 1000).toFixed(1),
      status: "error",
      error: error.message,
      groups: [],
      comparison: {},
      leaked: [],
      invariants: [],
      flags: [error.message],
      verdict: "FAIL",
    };
  }
}

async function pool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function lane() {
    for (;;) {
      const index = next; next += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
      const result = results[index];
      console.log(`[${result.verdict}] ${result.id} ${result.seconds}s status=${result.status} groups=${result.groups.length} flags=${result.flags.length}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return results;
}

(async () => {
  fs.mkdirSync(path.join(OUT_DIR, "raw"), { recursive: true });
  await signIn();
  const sources = {};
  for (const [key, id] of Object.entries(SOURCES)) sources[key] = await request(`/api/v1/syllabus/${id}`);
  console.log(`API ${API} sources modern=${SOURCES.modern} old=${SOURCES.old} concurrency=${CONCURRENCY}`);

  const only = process.env.ONLY ? new Set(process.env.ONLY.split(",").map(value => value.trim())) : null;
  const selected = only ? SCENARIOS.filter(scenario => only.has(scenario.id)) : SCENARIOS;
  const results = await pool(selected, CONCURRENCY, scenario => runScenario(scenario, sources));

  const compact = results.map(result => ({
    id: result.id,
    source: result.source,
    sections: result.sections ?? (result.section ? [result.section] : []),
    instruction: result.instruction,
    draftId: result.draftId,
    proposalId: result.proposalId,
    status: result.status,
    verdict: result.verdict,
    seconds: result.seconds,
    noChanges: result.noChanges,
    groups: result.groups,
    comparison: result.comparison,
    leaked: result.leaked,
    invariants: result.invariants,
    notes: result.notes,
    flags: result.flags,
    error: result.error,
  }));
  fs.writeFileSync(path.join(OUT_DIR, "summary.json"), JSON.stringify(compact, null, 2));
  for (const result of results) {
    fs.writeFileSync(path.join(OUT_DIR, "raw", `${result.id}.json`), JSON.stringify(result, null, 2));
  }
  const lines = [
    `# Strategic API matrix ${RUN_ID}`,
    "",
    `API: ${API} · concurrency: ${CONCURRENCY} · term: ${TERM_WEEKS}`,
    "",
    "| Scenario | Sections | Status | Groups | Preserved/Filled/Rewritten | Leak | Flags | Notes |",
    "|---|---|---|---|---|---|---|---|",
  ];
  for (const result of results) {
    const cells = Object.entries(result.comparison ?? {}).map(([key, value]) =>
      `${key}: ${value.preserved}/${value.filled}/${value.rewritten}`).join("; ");
    lines.push(`| ${result.id} | ${(result.sections ?? [result.section]).filter(Boolean).join(", ")} | ${result.status} · ${result.verdict} | ${result.groups.map(group => `${group.section}:${group.operation}`).join(", ")} | ${cells} | ${result.leaked.join(", ") || "none"} | ${result.flags.join(" | ") || "none"} | ${(result.notes ?? []).join(" | ") || "none"} |`);
  }
  fs.writeFileSync(path.join(OUT_DIR, "summary.md"), lines.join("\n"));
  console.log(`\nSaved ${OUT_DIR}`);
  console.log(lines.slice(4).join("\n").slice(0, 6000));
})().catch(error => { console.error("ERROR", error.message); process.exit(1); });
