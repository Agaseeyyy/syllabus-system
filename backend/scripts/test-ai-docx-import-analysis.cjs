"use strict";

const fs = require("node:fs");
const path = require("node:path");

const repo = path.resolve(__dirname, "../..");
const api = process.env.QA_API_ROOT || "http://localhost:5000";
const file = path.resolve(process.env.QA_DOCX_PATH || "/home/agaseeyyy/Downloads/ITA-315-Methods-of-Research-in-Computing_Omorog_Ramizares_GAD-AI-VERSION.docx");
const output = path.resolve(process.env.QA_OUTPUT || path.join(repo, "test-results", "ai-docx-import-" + new Date().toISOString().replaceAll(":", "-")));
const courseId = process.env.QA_COURSE_ID || "cmv0hgkmj00013qsex0nm56r1";
const curriculumId = process.env.QA_CURRICULUM_ID || "cmu5o0a8q0000zmse4o8n6hzf";

async function main() {
  if (!fs.existsSync(file)) throw new Error("DOCX fixture not found: " + file);
  const login = await fetch(api + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify({
      email: process.env.QA_EMAIL || "qa-instructor@cspc.edu.ph",
      password: process.env.QA_PASSWORD || "QAPassword123!",
    }),
  });
  if (!login.ok) throw new Error("QA sign-in failed with HTTP " + login.status);
  const cookie = login.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  const form = new FormData();
  form.append("courseId", courseId);
  form.append("curriculumId", curriculumId);
  form.append("file", new Blob([fs.readFileSync(file)]), path.basename(file));
  const startedAt = new Date().toISOString();
  const started = Date.now();
  let response;
  let data;
  try {
    response = await fetch(api + "/api/v1/syllabus/import?analyzeOnly=true", {
      method: "POST",
      headers: { cookie, origin: "http://localhost:3000" },
      body: form,
      signal: AbortSignal.timeout(120000),
    });
    data = await response.json();
  } catch (error) {
    data = { error: String(error.message) };
  }
  const outcome = response?.ok ? "analysis-completed" : "analysis-failed";
  const row = {
    id: "DOCX-IMPORT-ANALYSIS",
    category: "docx-import",
    instruction: "Upload the Methods of Research in Computing DOCX and analyze its section mappings without creating a draft.",
    expected: "Return DOCX analysis and mapped-section metadata without creating a syllabus draft.",
    outcome,
    sourceFile: path.basename(file),
    sourceBytes: fs.statSync(file).size,
    courseId,
    curriculumId,
    elapsedSeconds: Math.round((Date.now() - started) / 1000),
    httpStatus: response?.status ?? null,
    message: data?.message || data?.error || null,
    analysisKeys: data?.resources ? Object.keys(data.resources) : [],
  };
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, "results.json"), JSON.stringify({
    corpus: "live-docx-import-analysis-v1",
    startedAt,
    recordedAt: new Date().toISOString(),
    endpoint: api + "/api/v1/syllabus/import?analyzeOnly=true",
    executionType: "Live DOCX upload; analysis only; does not create a draft",
    total: 1,
    completed: 1,
    results: [row],
  }, null, 2));
  console.log(JSON.stringify({ output, ...row }));
  if (!response?.ok) process.exitCode = 1;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
