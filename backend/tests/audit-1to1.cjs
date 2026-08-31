/**
 * 1:1 audit — compiled build vs original template text.
 * Usage: cd backend && node tests/audit-1to1.cjs
 */
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const TEMPLATE_ID = "cmtfg5kq50005q8seoaf4qvwk";
const BASE = "http://localhost:5000";

async function api(method, p, body, cookie) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: { "Content-Type": "application/json", Cookie: cookie, Origin: "http://localhost:3000" },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res;
}
async function signIn() {
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
    body: JSON.stringify({ email: "qa-admin@cspc.edu.ph", password: "QAPassword123!" }),
  });
  if (!res.ok) throw new Error("sign-in failed: " + res.status);
  return (res.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
}

const BUILD_SCRIPT = `
(async () => {
  const { generateTemplateDocument } = require('./src/modules/templates/template-export.service');
  const { buildPlaceholderContents } = require('./src/modules/templates/utils/build-placeholder-contents');
  const structure = JSON.parse(require('fs').readFileSync('/tmp/audit-structure.json', 'utf8'));
  const out = await generateTemplateDocument('${TEMPLATE_ID}', buildPlaceholderContents(structure), { structure });
  require('fs').writeFileSync('/tmp/audit-compiled.docx', out.buffer);
  process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
`;

function extractDocxText(absDocx, tag) {
  execSync(`rm -rf /tmp/audit-${tag} && mkdir /tmp/audit-${tag} && cd /tmp/audit-${tag} && unzip -q -o ${absDocx} word/document.xml`);
  return execSync(
    "node -e \"const x=require('fs').readFileSync('/tmp/audit-" + tag + "/word/document.xml','utf8');process.stdout.write(x.replace(/<[^>]+>/g,'\\n').replace(/\\n+/g,'\\n'))\"",
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }
  );
}

(async () => {
  const cookie = await signIn();
  const structureRes = await api("GET", `/api/v1/templates/${TEMPLATE_ID}/structure`, null, cookie);
  const { structure } = await structureRes.json();
  const semRes = await api("GET", `/api/v1/templates/${TEMPLATE_ID}/semantic`, null, cookie);
  const semantic = (await semRes.json()).semanticStructure;

  console.log("== SAVED STRUCTURE ==");
  console.log("vars:", (structure.variables || []).map(v => `${v.name}@${v.source?.blockId}`).join(", "));
  console.log("loops:", (structure.loops || []).map(l => l.name + "@" + l.source?.tableBlockId).join(", "));
  console.log("regions:", (structure.regions || []).map(r => r.name).join(", ") || "none");
  console.log("removeBlocks:", JSON.stringify(structure.removeBlocks));

  fs.writeFileSync("/tmp/audit-structure.json", JSON.stringify(structure));
  execSync(`node tests/lib-build-extract.cjs /tmp/audit-structure.json ${TEMPLATE_ID}`, { cwd: path.resolve(__dirname, ".."), timeout: 180000, stdio: "inherit" });

  const compiledText = extractDocxText("/tmp/audit-compiled.docx", "c");
  fs.writeFileSync("/tmp/audit-compiled.txt", compiledText);

  // original path from DB
  const tplRes = await api("GET", `/api/v1/templates/${TEMPLATE_ID}`, null, cookie);
  const tpl = await tplRes.json();
  const origPath = (tpl.originalPath || tpl.path).replace(/^.*templates\//, "");
  const originalText = extractDocxText(path.resolve(__dirname, "../uploads/templates", origPath), "o");
  fs.writeFileSync("/tmp/audit-original.txt", originalText);

  const strip = (s) => s.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
  const compiledCore = strip(compiledText);

  const missing = [];
  for (const s of semantic.sections) {
    const probe = s.type === "table"
      ? (s.fullRows?.[0] || []).join(" ")
      : String(s.fullText ?? s.text ?? "");
    const core = strip(probe).slice(0, 50);
    if (core.length < 4) continue;
    if (!compiledCore.includes(core)) missing.push(`${s.blockId} [${s.type}] ${probe.replace(/\s+/g, " ").slice(0, 75)}`);
  }
  console.log("\n== MISSING FROM COMPILED (" + missing.length + "/" + semantic.sections.length + ") ==");
  missing.forEach(m => console.log("  " + m));

  const placeholders = compiledText.match(/\[INSERT YOUR [^\]]*\]/g) || [];
  console.log("\n== PLACEHOLDERS IN COMPILED (" + placeholders.length + ") ==");
  [...new Set(placeholders)].slice(0, 40).forEach(p => console.log("  " + p));
})().catch(e => { console.error("ERROR:", e.message); process.exit(1); });
