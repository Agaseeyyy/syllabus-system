"use strict";
// Post-deploy live check for the v6 unit-coverage contract and the section
// choice card. READ-ONLY on sources. Generation runs only on disposable
// qa-v6-* DRAFT clones; no proposal is applied.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const OUT = __dirname;
const REPO = path.resolve(OUT, "../..");
const PARENT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system";
const BASE = process.env.V6_BASE || "http://127.0.0.1:5000";
const SOURCE = "dae_p2_e2";
const EMAIL = "qa-instructor@cspc.edu.ph";
const PASSWORD = "QAPassword123!";
const RUN = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
const EXPLICIT = "Create the learning plan for this course. For Week 1, explicitly include GAD policy (Gender and Development) and Responsible Use of AI as topics. Add measurable outcomes for gender-responsive and inclusive research practices and for responsible AI use. Use a formal academic tone and concise topic phrasing.";
const ADD = "Add GAD policy and Responsible Use of AI to Week 1 only. Do not change any other week.";
const OATES = "cmu1l8hb902zuf18kkqey5d7g";

process.chdir(path.join(PARENT, "backend"));
require(path.join(REPO, "node_modules/dotenv")).config({ path: path.join(PARENT, "backend/.env"), quiet: true });
const { prisma } = require(path.join(PARENT, "backend/src/shared/lib/db"));

const save = (name, value) => fs.writeFileSync(path.join(OUT, name), `${JSON.stringify(value, null, 2)}\n`);
const hash = (value) => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const stamp = () => new Date().toISOString();
const plain = (value) => String(value ?? "")
  .replace(/<\/(?:p|div|li|ul|ol|h[1-6])\b[^>]*>/gi, "\n")
  .replace(/<br\s*\/?>/gi, "\n")
  .replace(/<[^>]*>/g, " ")
  .replace(/&nbsp;/gi, " ")
  .replace(/&amp;/gi, "&")
  .replace(/[ \t]+/g, " ")
  .split("\n").map((line) => line.trim()).filter(Boolean).join("\n");

async function snapshot(id) {
  const s = await prisma.Syllabus.findUnique({ where: { id }, include: { courses: true, instructors: true } });
  if (!s) throw new Error(`source ${id} missing`);
  return {
    id: s.id, courseCode: s.courses?.courseCode, academicYear: s.academicYear,
    updatedAt: s.updatedAt.toISOString(), contentsHash: hash(s.contents),
    learningPlanRows: Array.isArray(s.contents?.learning_plan) ? s.contents.learning_plan.length : null,
    outlineRows: Array.isArray(s.contents?.course_outline) ? s.contents.course_outline.length : null,
    proposalCount: await prisma.syllabusAiUpdate.count({ where: { syllabusId: id } }),
  };
}

async function cloneSource(tag, emptyPlan) {
  const src = await prisma.Syllabus.findUnique({ where: { id: SOURCE }, include: { instructors: true } });
  if (!src) throw new Error(`source ${SOURCE} not found`);
  const academicYear = `qa-v6-${tag}-${RUN}`;
  await prisma.Syllabus.deleteMany({ where: { academicYear } });
  const contents = structuredClone(src.contents ?? {});
  if (emptyPlan) contents.learning_plan = [];
  const created = await prisma.Syllabus.create({
    data: {
      academicYear, semester: src.semester, yearLevel: src.yearLevel, status: "DRAFT", archived: false,
      checkedAt: src.checkedAt, contents, selectedProgramOutcomes: src.selectedProgramOutcomes ?? undefined,
      choiceSelections: src.choiceSelections ?? undefined, standardsSnapshot: src.standardsSnapshot ?? undefined,
      templateId: src.templateId, courseId: src.courseId, curriculumId: src.curriculumId,
      creatorId: src.creatorId, isPublic: false, publicShareToken: null,
      editLockUserId: null, editLockUserName: null, editLockExpiresAt: null,
      instructors: { connect: src.instructors.map((item) => ({ id: item.id })) },
    },
  });
  return { tag, cloneId: created.id, academicYear, emptyPlan, courseCode: src.courses?.courseCode ?? "ITA 315" };
}

let cookie = "";
async function login() {
  const response = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const setCookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  const body = await response.text();
  if (!response.ok) throw new Error(`login failed ${response.status}: ${body.slice(0, 300)}`);
  cookie = setCookies.map((item) => item.split(";")[0]).join("; ");
  if (!cookie) throw new Error("login returned no set-cookie headers");
}

async function api(pathname, options = {}) {
  if (!cookie) await login();
  const headers = { ...(options.headers ?? {}), Cookie: cookie };
  let response = await fetch(`${BASE}${pathname}`, { ...options, headers });
  let text = await response.text();
  if (response.status === 401 || response.status === 403) {
    await login();
    headers.Cookie = cookie;
    response = await fetch(`${BASE}${pathname}`, { ...options, headers });
    text = await response.text();
  }
  return { status: response.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
}

async function getDraft(id) {
  const { status, text, json } = await api(`/api/v1/syllabus/${id}`);
  if (status !== 200 || !json) throw new Error(`GET draft ${id}: ${status} ${text.slice(0, 300)}`);
  return json;
}

async function pollJob(jobId, prefix) {
  const deadline = Date.now() + 20 * 60 * 1000;
  let poll = null;
  let count = 0;
  while (Date.now() < deadline) {
    await sleep(5000);
    const { json } = await api(`/api/v1/ai/generate-syllabus/${jobId}`);
    count++;
    if (!json) continue;
    poll = json;
    if (count % 6 === 0 || !["pending", "running"].includes(json.status)) {
      console.log(prefix, "poll", count, json.status, json.progress?.current ?? "");
    }
    save(`${prefix}-poll.json`, json);
    if (["done", "failed", "cancelled", "canceled"].includes(json.status)) break;
  }
  return { poll, count };
}

async function generate(meta, instruction, prefix, { segment = false, selectedBookIds = [] } = {}) {
  const draft = await getDraft(meta.cloneId);
  const payload = segment
    ? {
      syllabusId: meta.cloneId, mode: "segment", auto: false, includeKeys: ["learning_plan"],
      instruction, withBookLookup: true, selectedBookIds, exclusiveBooks: false,
      contextSections: Object.fromEntries(Object.entries(draft.contents ?? {}).filter(([key]) => key !== "learning_plan")),
      currentContents: draft.contents, baseUpdatedAt: draft.updatedAt,
      standardsRevision: draft.standardsRevision, requestId: `qa-v6-${prefix}-${Date.now()}`,
    }
    : {
      syllabusId: meta.cloneId, mode: "full", auto: true, instruction, withBookLookup: true,
      selectedBookIds, exclusiveBooks: false, currentContents: draft.contents,
      baseUpdatedAt: draft.updatedAt, standardsRevision: draft.standardsRevision,
      requestId: `qa-v6-${prefix}-${Date.now()}`,
    };
  save(`${prefix}-payload.json`, payload);
  const submitted = await api("/api/v1/ai/generate-syllabus", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  save(`${prefix}-submit.json`, { http: submitted.status, ...(submitted.json ?? { raw: submitted.text.slice(0, 800) }) });
  if (!submitted.json?.jobId) return { terminal: "submit-failed", http: submitted.status, error: submitted.text.slice(0, 800) };
  const { poll, count } = await pollJob(submitted.json.jobId, prefix);
  const proposal = poll?.result?.proposal ?? poll?.proposal ?? null;
  if (proposal) save(`${prefix}-proposal.json`, proposal);
  return { jobId: submitted.json.jobId, polls: count, poll, proposal };
}

function mappingOf(proposal) {
  const group = proposal?.groups?.find((item) => item.targetSection === "learning_plan");
  return {
    group,
    mapping: group?.metadata?.referenceMapping?.find((item) => item.rowIndex === 0) ?? null,
    review: group?.metadata?.referenceReview?.find((item) => item.rowIndex === 0) ?? null,
  };
}

(async () => {
  const before = await snapshot(SOURCE);
  save("source-before.json", before);
  const fresh = await cloneSource("fresh", true);
  const existing = await cloneSource("choice", false);
  save("clones.json", { run: RUN, base: BASE, source: SOURCE, fresh, existing });
  const results = {};
  try {
    await login();
    console.log("login ok");

    const freshRun = process.env.V6_FULL_AUTO === "1"
      ? await generate(fresh, EXPLICIT, "fresh-full", {})
      : await generate(fresh, EXPLICIT, "fresh", { segment: true, selectedBookIds: [OATES] });
    const { group, mapping, review } = mappingOf(freshRun.proposal);
    const week1 = group?.changes?.[0] ?? null;
    results.fresh = {
      cloneId: fresh.cloneId, jobId: freshRun.jobId, polls: freshRun.polls,
      terminal: freshRun.poll?.status ?? "unknown", proposalId: freshRun.proposal?.proposalId ?? null,
      eventCounts: (freshRun.poll?.events ?? []).reduce((counts, event) => {
        counts[event.type] = (counts[event.type] ?? 0) + 1; return counts;
      }, {}),
      week1: week1 ? {
        week: week1.time_frame ?? week1.week ?? null,
        topics: plain(week1.content_area).split("\n").filter(Boolean),
        outcomes: plain(week1.desired_learning_outcomes).split("\n").filter(Boolean),
      } : null,
      requiredUnits: mapping?.topics?.[0]?.requiredUnits ?? null,
      mapping: mapping ? {
        status: mapping.status, gaps: mapping.gaps, assignments: mapping.assignments?.length ?? 0,
        sources: mapping.sources?.map((source) => ({ sourceId: source.sourceId, title: source.title })),
        renderedCitations: mapping.renderedCitations,
        citationCellHash: mapping.citationCellHash,
      } : null,
      review: review ? {
        advisoryVerdict: review.advisoryVerdict, rowStatus: review.rowStatus,
        uncoveredSubtopics: review.uncoveredSubtopics, evidenceStatus: review.evidenceStatus,
      } : null,
    };
    save("fresh-result.json", results.fresh);

    const choiceRun = await generate(existing, ADD, "choice");
    results.choice = {
      cloneId: existing.cloneId, jobId: choiceRun.jobId, polls: choiceRun.polls,
      terminal: choiceRun.poll?.status ?? "unknown",
      reasonCode: choiceRun.poll?.reasonCode ?? null,
      clarificationKind: choiceRun.poll?.clarificationKind ?? null,
      clarificationPrompt: choiceRun.poll?.clarificationPrompt ?? null,
      clarificationAction: choiceRun.poll?.clarificationAction ?? null,
      proposalId: choiceRun.proposal?.proposalId ?? null,
    };
    save("choice-result.json", results.choice);

    const summary = { at: stamp(), base: BASE, source: SOURCE, prompts: { explicit: EXPLICIT, add: ADD }, results };
    save("live-evidence.json", summary);
    console.log(JSON.stringify({
      fresh: { terminal: results.fresh.terminal, proposal: results.fresh.proposalId,
        status: results.fresh.mapping?.status, gaps: results.fresh.mapping?.gaps?.map((gap) => ({ unitId: gap.unitId, phrase: gap.phrase, status: gap.status, reason: gap.reason })),
        requiredUnits: results.fresh.requiredUnits?.map((unit) => unit.text), review: results.fresh.review },
      choice: { terminal: results.choice.terminal, reasonCode: results.choice.reasonCode,
        message: results.choice.clarificationAction?.message, options: results.choice.clarificationAction?.options },
    }, null, 2));
  } finally {
    const cleanup = { at: stamp(), source: SOURCE, clones: [] };
    for (const meta of [fresh, existing]) {
      const proposals = await prisma.syllabusAiUpdate.count({ where: { syllabusId: meta.cloneId } });
      await prisma.syllabusAiUpdate.deleteMany({ where: { syllabusId: meta.cloneId } });
      await prisma.Syllabus.delete({ where: { id: meta.cloneId } });
      cleanup.clones.push({ tag: meta.tag, cloneId: meta.cloneId, academicYear: meta.academicYear, deletedProposals: proposals, deleted: true });
    }
    const after = await snapshot(SOURCE);
    cleanup.sourceBefore = before;
    cleanup.sourceAfter = after;
    cleanup.sourceUnchanged = JSON.stringify(before) === JSON.stringify(after);
    cleanup.residualQaV6Clones = await prisma.Syllabus.count({ where: { academicYear: { startsWith: "qa-v6-" } } });
    save("source-after.json", after);
    save("cleanup.json", cleanup);
    console.log(JSON.stringify({ cleanup }, null, 2));
    await prisma.$disconnect();
  }
})().catch(async (error) => {
  console.error("ERR", error.stack);
  try { await prisma.$disconnect(); } catch (_) {}
  process.exit(1);
});
