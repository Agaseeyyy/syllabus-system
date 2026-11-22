// Create a disposable CLONE of the source draft for SDG-pipeline live verification.
// The source draft is READ ONLY: only its fields are read, never written.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = `${ROOT}/test-records/sdg-pipeline-fix`;
const API = "http://localhost:5000/api/v1";
const COOKIE = readFileSync("/tmp/opencode/sdg-pipeline-fix/cookies.txt", "utf8").trim();
const headers = { "Content-Type": "application/json", Cookie: COOKIE, Origin: "http://localhost:3000" };
mkdirSync(OUT, { recursive: true });

const source = JSON.parse(readFileSync(`${OUT}/source-draft.json`, "utf8"));
const src = source.syllabus ?? source;

const baseBody = {
  courseId: src.courseId,
  curriculumId: src.curriculumId,
  templateId: src.template?.id ?? src.templateId,
  yearLevel: src.yearLevel,
  selectedProgramOutcomeIds: src.selectedProgramOutcomeIds,
  selectedProgramOutcomes: src.selectedProgramOutcomes,
  choiceSelections: src.choiceSelections,
};
const attempts = [];
let createText = null;
let create = null;
for (const academicYear of ["2031-2032", "2032-2033", "2033-2034", "2034-2035"]) {
  for (const semester of ["1st Semester", "2nd Semester"]) {
    const res = await fetch(`${API}/syllabus/draft`, { method: "POST", headers,
      body: JSON.stringify({ ...baseBody, academicYear, semester }) });
    const text = await res.text();
    attempts.push({ academicYear, semester, status: res.status });
    if (res.status === 200) { create = res; createText = text; break; }
  }
  if (create) break;
}
writeFileSync(`${OUT}/clone-create-response.json`, JSON.stringify({ attempts, body: createText }, null, 2));
if (!create) throw new Error(`all draft create attempts failed: ${JSON.stringify(attempts)}`);
const created = JSON.parse(createText);
const cloneId = created.resources?.id ?? created.syllabus?.id ?? created.id;

let clone = JSON.parse(await (await fetch(`${API}/syllabus/${cloneId}`, { headers })).text());
clone = clone.syllabus ?? clone;
// Seed the clone from the source; this is the ONLY write to the clone.
const seed = await fetch(`${API}/syllabus/${cloneId}`, {
  method: "PATCH", headers,
  body: JSON.stringify({ contents: src.contents, expectedUpdatedAt: clone.updatedAt }),
});
const seedText = await seed.text();
writeFileSync(`${OUT}/clone-seed-response.json`, JSON.stringify({ status: seed.status, body: seedText.slice(0, 400) }, null, 2));
if (seed.status !== 200) throw new Error(`clone seed ${seed.status}: ${seedText.slice(0, 500)}`);
clone = JSON.parse(await (await fetch(`${API}/syllabus/${cloneId}`, { headers })).text());
clone = clone.syllabus ?? clone;

const state = {
  sourceId: src.id,
  cloneId,
  sourceUpdatedAt: src.updatedAt,
  cloneUpdatedAt: clone.updatedAt,
  contentsByteIdentical: JSON.stringify(src.contents) === JSON.stringify(clone.contents),
  rows: clone.contents?.learning_plan?.length,
  courseSdgs: clone.choiceSelections?._courseSdgs,
  standardsRevision: clone.standardsRevision,
};
writeFileSync(`${OUT}/clone-state.json`, JSON.stringify(state, null, 2));
writeFileSync(`${OUT}/clone-draft.json`, JSON.stringify(clone, null, 2));
console.log(JSON.stringify(state, null, 2));
