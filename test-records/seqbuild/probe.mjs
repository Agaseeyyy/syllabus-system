// Probe the four test drafts via the live backend API (QA sign-in).
const API = "http://localhost:5000/api";
const IDS = {
  "IT101 (Track A)": "cmweqphg30001u9seyysrzc3i",
  "BSCS (Track B)": "cmwkp160n0008qwse55hqkmna",
  "BLIS (Track C)": "cmwkp1n7r000aqwsex95gwfzr",
  "ITA315 (Track D)": "cmwh9364l0000emsevbuas6vs",
};

let cookie = "";
async function signIn() {
  const r = await fetch(API + "/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify({ email: process.env.QA_EMAIL || "qa-instructor@cspc.edu.ph", password: process.env.QA_PASSWORD || "QAPassword123!" }),
  });
  if (!r.ok) throw new Error("sign-in HTTP " + r.status + " " + (await r.text()).slice(0, 300));
  cookie = r.headers.getSetCookie().map((v) => v.split(";")[0]).join("; ");
}
async function get(id) {
  const r = await fetch(API + "/v1/syllabus/" + id, { headers: { cookie, origin: "http://localhost:3000" } });
  const t = await r.text();
  if (!r.ok) return { http: r.status, raw: t.slice(0, 500) };
  return JSON.parse(t);
}

await signIn();
for (const [name, id] of Object.entries(IDS)) {
  const d = await get(id);
  console.log("\n===== " + name + " (" + id + ") =====");
  if (d.http) { console.log("HTTP " + d.http, d.raw); continue; }
  console.log("status:", d.status, "| updatedAt:", d.updatedAt, "| standardsRevision:", d.standardsRevision, "| AY:", d.academicYear, d.semester);
  const c = d.contents || {};
  console.log("contents keys:", Object.keys(c).join(", "));
  for (const [k, v] of Object.entries(c)) {
    const s = typeof v === "string" ? v : JSON.stringify(v);
    console.log("  - " + k + ": " + s.length + " chars :: " + s.replace(/\s+/g, " ").slice(0, 110));
  }
  console.log("selectedProgramOutcomes:", (d.selectedProgramOutcomes || []).length);
  console.log("templateId:", d.templateId, "courseId:", d.courseId, "curriculumId:", d.curriculumId);
}
