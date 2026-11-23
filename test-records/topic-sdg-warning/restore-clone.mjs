// Restore the disposable clone to its original fully-unmapped state after V5.
import { readFileSync, writeFileSync } from "node:fs";
const ROOT = "/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection";
const OUT = `${ROOT}/test-records/topic-sdg-warning`;
const CLONE = "cmws3nac900033wse4p5q2yqk";
const API = "http://localhost:5000/api/v1";
const cookies = JSON.parse(readFileSync(`${OUT}/cookies.json`, "utf8"));
const browser = (await import("playwright")).chromium;
const b = await browser.launch({ headless: true });
const context = await b.newContext();
await context.addCookies(cookies);
const current = await (await context.request.get(`${API}/syllabus/${CLONE}`)).json();
const original = JSON.parse(readFileSync(`${OUT}/clone-before.json`, "utf8"));
const res = await context.request.patch(`${API}/syllabus/${CLONE}`, {
  data: {
    contents: original.contents,
    standardsRevision: original.standardsRevision,
    expectedUpdatedAt: current.updatedAt,
  },
});
const after = await (await context.request.get(`${API}/syllabus/${CLONE}`)).json();
const result = {
  patchStatus: res.status(),
  sdgIds: (after.contents?.learning_plan ?? []).map((r) => r._sdgIds),
  contentRestored: JSON.stringify(after.contents) === JSON.stringify(original.contents),
};
writeFileSync(`${OUT}/restore-result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await b.close();
