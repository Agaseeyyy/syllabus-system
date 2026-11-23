import { readFileSync, writeFileSync } from "node:fs";
import { removeMarkedSdgAnnotation } from "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection/shared/dist/index.js";

const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = `${ROOT}/test-records/topic-sdg-warning`;
const CLONE = "cmws3nac900033wse4p5q2yqk";
const API = "http://localhost:5000/api/v1";
const COOKIE = readFileSync(`${OUT}/cookies.txt`, "utf8").trim();
const headers = { "Content-Type": "application/json", Cookie: COOKIE, Origin: "http://localhost:3001" };

const draft = JSON.parse(readFileSync(`${OUT}/clone-final.json`, "utf8"));
const contents = structuredClone(draft.contents);
const rows = contents.learning_plan ?? [];
for (const row of rows) {
  if (typeof row.content_area === "string") row.content_area = removeMarkedSdgAnnotation(row.content_area);
  row._sdgIds = "[]";
}
const payload = {
  contents,
  standardsRevision: draft.standardsRevision,
  expectedUpdatedAt: draft.updatedAt,
};
const res = await fetch(`${API}/syllabus/${CLONE}`, { method: "PATCH", headers, body: JSON.stringify(payload) });
const text = await res.text();
writeFileSync(`${OUT}/v4-reset-response.json`, JSON.stringify({ status: res.status, body: text.slice(0, 1000) }, null, 2));
console.log("reset", res.status, text.slice(0, 200));
if (res.ok) {
  const check = await fetch(`${API}/syllabus/${CLONE}`, { headers });
  const now = await check.json();
  writeFileSync(`${OUT}/clone-v4-unmapped.json`, JSON.stringify(now, null, 2));
  console.log("sdg now", JSON.stringify((now.contents?.learning_plan ?? []).map((r) => r._sdgIds)));
}
