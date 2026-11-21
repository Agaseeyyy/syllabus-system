import fs from "node:fs";
const API = "http://localhost:5000/api";
let cookie = "";
const signIn = async () => {
  const r = await fetch(API + "/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify({ email: process.env.QA_EMAIL || "qa-instructor@cspc.edu.ph", password: process.env.QA_PASSWORD }) });
  cookie = r.headers.getSetCookie().map((v) => v.split(";")[0]).join("; ");
};
const req = async (ep) => {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(API + ep, { headers: { cookie, origin: "http://localhost:3000" } });
    if (r.status === 401) { await signIn(); continue; }
    const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = { raw: t.slice(0, 300) }; }
    if (!r.ok) throw new Error("HTTP " + r.status + " " + JSON.stringify(d).slice(0, 300));
    return d;
  }
};
await signIn();
const out = {};
for (const [label, id] of [
  ["BSCS (stale PROPOSED)", "cmwkp160n0008qwse55hqkmna"],
  ["ITA315 (3 stale PROPOSED)", "cmwh9364l0000emsevbuas6vs"],
  ["IT101 (fresh replay proposal)", "cmweqphg30001u9seyysrzc3i"],
]) {
  const d = await req("/v1/syllabus/" + id + "/ai-updates/pending");
  const rows = (d.proposals || []).map((p) => ({ id: p.proposalId, status: p.status, createdAt: p.createdAt, expiresAt: p.expiresAt, baseUpdatedAt: p.baseUpdatedAt }));
  out[label] = { endpoint: "GET " + API + "/v1/syllabus/" + id + "/ai-updates/pending", returned: rows.length, rows };
  console.log(label, "returned=" + rows.length, JSON.stringify(rows));
}
fs.writeFileSync("/tmp/opencode/rubric-fix/pending-check.json", JSON.stringify(out, null, 2));
