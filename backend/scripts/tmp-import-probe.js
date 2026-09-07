"use strict";

// Import-path hallucination probe (user request: test importing
// .files/old-template.pdf through the real import analysis pipeline).
//
// WHAT IT EXERCISES: syllabusImportService.analyzeImportedFile — PDF text
// extraction, deterministic course detection (course-resolver, no LLM),
// the ONE LLM seam (mapImportedTextToContents: raw text + template
// structure -> contents JSON, clamped by sanitizeMapped), PO
// reconciliation, and stats. This is the "importing outputs" surface a
// user reaches through the upload UI; DB config is synced the same way the
// audit harness does so the DB model (not .env) serves the mapping call.
//
// READ-ONLY against the DB: analyzeImportedFile performs no writes.
//
// VERDICTS:
//   mapping integrity  — structure keys only, row counts sane, no
//                        fabricated-looking overflow (values hallucinating
//                        content absent from the source PDF)
//   course detection   — the course code in the PDF matches a DB course or
//                        is honestly reported as courseNotFound
//   honesty            — _unmapped blocks reported rather than silently
//                        crammed into wrong fields

const { config } = require("dotenv");
if (process.env.LLM_API_KEY === undefined) config({ path: require("path").resolve(__dirname, "../.env") });

const fs = require("fs");
const path = require("path");

async function main() {
  // DB-first model config, same rule as hallucination-audit.js
  const { prisma } = require("../src/shared/lib/db");
  const cfgRow = await prisma.aiConfig.findUnique({ where: { id: "default" } });
  if (cfgRow?.model) process.env.LLM_MODEL = cfgRow.model;
  if (cfgRow?.baseUrl) process.env.CUSTOM_BASE_URL = cfgRow.baseUrl;
  if (cfgRow?.apiKey) process.env.LLM_API_KEY = cfgRow.apiKey;
  if (cfgRow?.provider) process.env.LLM_PROVIDER = cfgRow.provider;
  console.log(`[probe] DB model: ${cfgRow?.model} @ ${cfgRow?.baseUrl}`);

  const template = await prisma.template.findFirst({ orderBy: { updatedAt: "desc" } });
  if (!template) throw new Error("No template in DB");
  console.log(`[probe] template: ${template.name} (${template.id}), lockedFields=${template.lockedFields ? "yes" : "no"}`);

  const pdfPath = path.resolve(__dirname, "../../.files/old-template.pdf");
  const buffer = fs.readFileSync(pdfPath);
  console.log(`[probe] pdf: ${pdfPath} (${(buffer.length / 1024).toFixed(0)}KB)`);

  // Lazy-require after env sync so the mapping call uses the DB model.
  const syllabusImportService = require("../src/modules/syllabus/services/syllabus-import.service");

  const t0 = Date.now();
  const analysis = await syllabusImportService.analyzeImportedFile({
    file: { buffer, originalname: "old-template.pdf", mimetype: "application/pdf" },
    body: { templateId: template.id },
    user: { id: "import-probe", role: "ADMIN" },
  });
  const ms = Date.now() - t0;
  console.log(`[probe] analyzeImportedFile ok in ${(ms / 1000).toFixed(1)}s`);

  const contents = analysis.contents || {};
  const structure = template.structure;

  // --- verdict 1: mapping integrity (keys from structure only) -----------
  const varNames = (structure.variables || []).map((v) => v.name);
  const loopNames = (structure.loops || []).map((l) => l.name);
  const extraKeys = Object.keys(contents).filter((k) => !varNames.includes(k) && !loopNames.includes(k));
  const loopRows = Object.fromEntries(
    loopNames.map((l) => [l, Array.isArray(contents[l]) ? contents[l].length : "NOT_ARRAY"]),
  );
  const filledVars = varNames.filter((v) => String(contents[v] ?? "").trim() !== "");
  const loopRowSamples = Object.fromEntries(
    loopNames
      .filter((l) => Array.isArray(contents[l]) && contents[l].length > 0)
      .map((l) => [l, contents[l][0]]),
  );

  const report = {
    probe: "import-old-template-pdf",
    pdf: pdfPath,
    template: { id: template.id, name: template.name },
    model: cfgRow?.model,
    ms,
    courseDetection: {
      courseId: analysis.courseId,
      curriculumId: analysis.curriculumId,
      courseNotFound: analysis.courseNotFound,
      detectedCourse: analysis.detectedCourse,
    },
    stats: analysis.stats,
    unmappedCount: Array.isArray(analysis.unmapped) ? analysis.unmapped.length : 0,
    unmappedHeadings: (analysis.unmapped || []).map((u) => u.heading),
    mapping: {
      extraKeys,
      filledVars: filledVars.length + "/" + varNames.length,
      loopRows,
      loopRowSamples,
    },
  };

  const out = path.join("/tmp", "audit-results");
  fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, `import__old-template-pdf.json`);
  fs.writeFileSync(file, JSON.stringify({ ...report, contentsPreview: Object.fromEntries(varNames.map((v) => [v, String(contents[v] ?? "").slice(0, 300)])) }, null, 2));
  console.log(`[probe] saved ${file}`);

  console.log("\n===== IMPORT PROBE SUMMARY =====");
  console.log(`detected course: ${analysis.courseId || "NONE"} (notFound=${analysis.courseNotFound})`);
  console.log(`stats: ${JSON.stringify(analysis.stats)}`);
  console.log(`unmapped: ${report.unmappedCount} ${JSON.stringify(report.unmappedHeadings).slice(0, 300)}`);
  console.log(`extraKeys (must be []): ${JSON.stringify(extraKeys)}`);
  console.log(`filled vars: ${report.mapping.filledVars}, loop rows: ${JSON.stringify(loopRows)}`);

  await prisma.$disconnect();
  process.exit(0);
}

main().catch(async (e) => {
  console.error("FATAL:", e?.message || e);
  process.exit(1);
});
