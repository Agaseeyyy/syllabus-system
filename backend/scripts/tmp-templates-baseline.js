"use strict";

// Templates-module characterization baseline (pre/post refactor acceptance).
//
// WHAT IT COVERS (all deterministic stages of the templates pipeline):
//   1. extractSemanticStructure on .files/new-template.docx — the analyzation
//      pipeline's deterministic core (sections, tables, blockIds, fullText).
//   2. DB cross-check: every variable/loop source.blockId stored in the DB
//      template's compiled structure must exist in the fresh extraction —
//      proves extraction still finds the anchors the DB was compiled from.
//   3. generateTaggedStructure + buildLockedFields on a fixed classification
//      fixture — snapshot hashes (the compile transform).
//   4. Structure layer units: validateTemplateData, initializeSyllabusContent,
//      prefillSelectedProgramOutcomesInContents (scalar + loop-only shapes),
//      normalizeCurriculumPoCoContents, fillEmptyWithPlaceholders,
//      buildSampleContents, structure-diff, locked-fields, course-metadata,
//      anchor-detection, parse-program-outcomes.
//   5. buildZodSchema against the live DB structure — pinned shape summary.
//   6. Render golden: buildDocumentWithDocbuilder on the DB template file with
//      placeholder contents → docx; word/document.xml text hash (timestamps
//      excluded); convertDocxBufferToPdf smoke via x2t.
//   7. LLM analyzation name-overlap (INFORMATIONAL ONLY — relay rotates
//      upstreams, so exact LLM output is not reproducible; we compare
//      variable/loop name overlap between a fresh analyzeTemplate run and the
//      DB structure, reported as a percentage, never gated).
//
// Usage:
//   node scripts/tmp-templates-baseline.js capture  → writes /tmp/templates-golden.json
//   node scripts/tmp-templates-baseline.js compare  → re-runs and diffs vs golden
// Exit 0 = identical (compare) or captured (capture); exit 1 = drift.

const { config } = require("dotenv");
if (process.env.DATABASE_URL === undefined) config({ path: require("path").resolve(__dirname, "../.env") });

const fs = require("fs");
const crypto = require("crypto");
const path = require("path");
const AdmZip = require("adm-zip");

const MODE = process.argv[2] || "compare";
const GOLDEN_PATH = "/tmp/templates-golden.json";
const DOCX_PATH = path.resolve(__dirname, "../../.files/new-template.docx");
const TEMPLATE_ID = "cmt6ofmrt00000eseyj9oessn";

const sha = (value) =>
  crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

async function main() {
  const results = {};
  const notes = [];

  // ---- Lazy requires AFTER env so DB config is right ----
  const templatesPublic = require("../src/modules/templates");
  const structurePublic = require("../src/modules/templates/structure");
  const {
    extractSemanticStructure,
    buildZodSchema,
    editableLoops,
    editableVariableNames,
    fillEmptyWithPlaceholders,
    findProgramOutcomesInLockedFields,
  } = templatesPublic;
  const { buildSampleContents } = require("../src/modules/templates/utils/build-sample-contents");
  const { buildPlaceholderContents } = require("../src/modules/templates/utils/build-placeholder-contents");
  const { buildDocumentWithDocbuilder } = require("../src/modules/templates/builder/document-builder.service");
  const { normalizeCurriculumPoCoContents } = require("../src/modules/templates/structure/rendering");
  const { convertDocxBufferToPdf } = require("../src/shared/lib/document-converter");
  const analysis = require("../src/modules/templates/template-analysis.service");
  const compile = require("../src/modules/templates/template-compile.service");
  const structureDiff = require("../src/modules/templates/utils/structure-diff");
  const parseProgramOutcomes = require("../src/modules/templates/utils/parse-program-outcomes");
  const { prisma } = require("../src/shared/lib/db");

  // ===== 1. Extraction golden =====
  const semantic = await extractSemanticStructure(DOCX_PATH, { includeFullText: true });
  results.extraction = {
    hash: sha({
      sections: semantic.sections,
      geometryVersion: semantic.geometryVersion,
    }),
    summary: {
      sections: (semantic.sections || []).length,
      paragraphs: (semantic.sections || []).filter((s) => s.type === "paragraph").length,
      tables: (semantic.sections || []).filter((s) => s.type === "table").length,
      tableIds: (semantic.sections || []).filter((s) => s.type === "table").map((t) => t.blockId).join(","),
      firstTitles: (semantic.sections || []).map((s) => (s.text || s.title || s.headerTexts?.[0] || "")).slice(0, 12).join("|").slice(0, 300),
    },
  };

  // ===== 2. DB cross-check: stored anchors exist in fresh extraction =====
  const template = await prisma.template.findUnique({ where: { id: TEMPLATE_ID } });
  if (!template) throw new Error(`DB template ${TEMPLATE_ID} not found`);
  const stored = template.structure || {};
  const blockIds = new Set();
  const collectCell = (cell) => { if (cell && typeof cell === "object" && cell.blockId) blockIds.add(cell.blockId); };
  const collectSection = (section) => {
    if (!section || typeof section !== "object") return;
    if (section.blockId) blockIds.add(section.blockId);
    if (section.type === "table") {
      for (const row of section.fullRows || []) for (const cell of row || []) collectCell(cell);
      for (const h of section.headerTexts || []) collectCell(h);
    }
    for (const child of section.sections || []) collectSection(child);
  };
  for (const section of semantic.sections || []) collectSection(section);
  const missingAnchors = [];
  for (const v of stored.variables || []) {
    const id = v?.source?.blockId;
    if (id && !blockIds.has(id)) missingAnchors.push(`var:${v.name}:${id}`);
  }
  for (const l of stored.loops || []) {
    const id = l?.source?.blockId;
    if (id && !blockIds.has(id)) missingAnchors.push(`loop:${l.name}:${id}`);
    for (const f of l?.fields || []) {
      const fid = f?.source?.blockId;
      if (fid && !blockIds.has(fid)) missingAnchors.push(`field:${l.name}.${f.name}:${fid}`);
    }
  }
  results.dbCrossCheck = {
    storedVars: (stored.variables || []).length,
    storedLoops: (stored.loops || []).length,
    extractionBlocks: blockIds.size,
    missingAnchors,
    ok: missingAnchors.length === 0,
  };

  // ===== 3. Compile transform golden (fixed classification fixture) =====
  const classificationFixture = {
    variables: [
      { name: "course_title", label: "Course Title", locked: false, source: { blockId: "p_3" } },
      { name: "course_code", label: "Course Code", locked: true, lockedValue: "IT 101", source: { blockId: "p_4" } },
      { name: "vision", label: "Vision", locked: false, source: { blockId: "p_10" }, replaceableRegion: { startBlockId: "p_10", endBlockId: "p_14" } },
    ],
    loops: [
      {
        name: "learning_plan",
        label: "Learning Plan",
        fields: [
          { name: "week", label: "Week", locked: true, source: { blockId: "tbl_1_r0_c0" } },
          { name: "topics", label: "Topics", locked: false, source: { blockId: "tbl_1_r0_c1" } },
        ],
        source: { blockId: "tbl_1" },
        rows: 10,
        lockedRows: 1,
      },
      {
        name: "program_outcomes_loop",
        label: "Program Outcomes",
        fields: [
          { name: "program_outcome", label: "PO", locked: true, source: { blockId: "tbl_2_r0_c0" } },
          { name: "program_indicator", label: "Indicator", locked: false, source: { blockId: "tbl_2_r0_c1" } },
        ],
        source: { blockId: "tbl_2" },
        rows: 12,
      },
    ],
    removeBlocks: ["tbl_9"],
    needsReview: [],
    sectionOrder: [],
  };
  const tagged = compile.generateTaggedStructure
    ? compile.generateTaggedStructure(classificationFixture)
    : null;
  results.compileTransform = {
    taggedHash: tagged ? sha(tagged) : "N/A",
    taggedSummary: tagged
      ? {
          vars: (tagged.variables || []).length,
          loops: (tagged.loops || []).length,
          varNames: (tagged.variables || []).map((v) => `${v.name}:${v.locked ? "L" : "u"}`).join(","),
          loopFieldLock: (tagged.loops || []).map((l) => `${l.name}:` + (l.fields || []).map((f) => (f.locked ? "L" : "u")).join("")).join(","),
        }
      : null,
    // buildLockedFields is internal to the compile service — golden the DB
    // row's stored lockedFields instead (state snapshot, not a unit call).
    dbLockedFieldsHash: sha(template.lockedFields || {}),
  };

  // ===== 4. Structure layer units =====
  const units = {};

  // validateTemplateData
  const goodData = { course_title: "X", learning_plan: [{ week: "1", topics: "t" }] };
  let vtErr = null;
  try {
    structurePublic.validateTemplateData(
      { variables: [{ name: "course_title" }], loops: [{ name: "learning_plan", fields: [{ name: "week" }, { name: "topics" }] }] },
      goodData,
    );
  } catch (e) { vtErr = e.message; }
  let vtErr2 = null;
  try {
    structurePublic.validateTemplateData(
      { variables: [{ name: "course_title" }], loops: [] },
      {},
    );
  } catch (e) { vtErr2 = e.message; }
  units.validateTemplateData = { validOk: vtErr === null, invalidMsg: vtErr2 };

  // initializeSyllabusContent
  const init = structurePublic.initializeSyllabusContent
    ? structurePublic.initializeSyllabusContent({ variables: [{ name: "a" }, { name: "b" }], loops: [{ name: "L", fields: [{ name: "f1" }, { name: "f2", locked: true }] }] })
    : null;
  units.initializeSyllabusContent = init ? { hash: sha(init), a: init.a, loopRows: JSON.stringify(init.L) } : null;

  // PO prefill both shapes
  const po = require("../src/modules/templates/structure/program-outcomes");
  const pos = [{ id: "PO1", text: "Apply computing knowledge." }, { id: "PO2", text: "Design solutions." }];
  const loopOnly = po.prefillSelectedProgramOutcomesInContents(
    { program_outcomes_loop: [{ program_outcome: "old", program_indicator: "keep" }] },
    { variables: [{ name: "course_title" }], loops: [{ name: "program_outcomes_loop", fields: [{ name: "program_outcome", locked: true }, { name: "program_indicator", locked: false }] }] },
    pos,
  );
  const scalarShape = po.prefillSelectedProgramOutcomesInContents(
    { program_outcomes: "" },
    { variables: [{ name: "program_outcomes" }], loops: [] },
    [{ id: "PO1", text: "Apply." }],
  );
  units.poPrefill = {
    loopOnlyHasPhantom: "program_outcomes" in loopOnly,
    loopOnlyRows: JSON.stringify(loopOnly.program_outcomes_loop),
    scalarFilled: Boolean(scalarShape.program_outcomes),
  };

  // normalizeCurriculumPoCoContents
  const norm = normalizeCurriculumPoCoContents(
    { program_outcomes_loop: [{ program_outcome: ["A", "B"] }] },
    { loops: [{ name: "program_outcomes_loop", fields: [{ name: "program_outcome" }] }] },
  );
  units.normalizePoCo = { hash: sha(norm) };

  // fillEmptyWithPlaceholders + buildSampleContents + buildPlaceholderContents
  const structureForFill = { variables: [{ name: "course_title" }, { name: "empty_var" }], loops: [{ name: "L", fields: [{ name: "f" }] }] };
  const filled = fillEmptyWithPlaceholders({ course_title: "X" }, structureForFill);
  units.fillPlaceholders = { hash: sha(filled), emptyVar: String(filled.empty_var).slice(0, 40) };
  const sample = buildSampleContents(structureForFill);
  units.buildSample = { hash: sha(sample) };
  const placeholder = buildPlaceholderContents(structureForFill);
  units.buildPlaceholder = { hash: sha(placeholder) };

  // structure-diff
  const diff = structureDiff.compareStructures
    ? structureDiff.compareStructures(
        { variables: [{ name: "a" }, { name: "b" }], loops: [] },
        { variables: [{ name: "a" }, { name: "c" }], loops: [] },
      )
    : null;
  units.structureDiff = { hash: sha(diff) };

  // parse-program-outcomes
  const parsedPos = parseProgramOutcomes.parseProgramOutcomes("PO1: Apply knowledge. PO2: Design solutions.");
  const lockedPos = parseProgramOutcomes.findProgramOutcomesInLockedFields({ program_outcomes: "PO1: One. PO2: Two." });
  units.parsePo = {
    parsed: JSON.stringify(parsedPos),
    lockedHash: sha(lockedPos),
  };

  // course-metadata
  const cm = require("../src/modules/templates/structure/course-metadata");
  const metaVals = cm.buildExactCourseMetadataValues
    ? cm.buildExactCourseMetadataValues({ course: { courseCode: "IT 101", title: "Intro to Computing", units: 3 }, academicYear: "2026-2027", semester: "1st Semester", yearLevel: 1, curriculum: { prerequisites: "None", instructors: [{ email: "a@cspc.edu.ph" }] } })
    : null;
  units.courseMetadata = { hash: sha(metaVals) };

  // anchor-detection
  const ad = require("../src/modules/templates/structure/anchor-detection");
  units.anchorDetection = {
    anchored: ad.isAnchorBasedLoop({ fields: [{ name: "a", locked: true }, { name: "b", locked: false }] }),
    notAnchored: ad.isAnchorBasedLoop({ fields: [{ name: "a", locked: false }] }),
    anchorField: ad.findAnchorField({ fields: [{ name: "x", locked: false }, { name: "y", locked: true }] })?.name,
  };

  results.structureUnits = units;

  // ===== 5. buildZodSchema against live DB structure =====
  const zod = buildZodSchema(stored, {}, {});
  const zodShape = {
    loops: editableLoops(stored).map((l) => `${l.name}(${(l.fields || []).map((f) => f.name).join(",")})`),
    vars: editableVariableNames(stored).join(","),
  };
  results.zodSchema = { shapeHash: sha(zodShape), shape: zodShape, zodParses: typeof zod?.safeParse === "function" };

  // ===== 6. Render golden =====
  const emptyContents = buildPlaceholderContents(stored);
  const built = await buildDocumentWithDocbuilder(template.path, emptyContents, { structure: stored });
  const docxBuffer = built.buffer ?? built;
  const zip = new AdmZip(docxBuffer);
  const docXml = zip.getEntry("word/document.xml")?.getData().toString("utf8") || "";
  const textOnly = docXml.replace(/<[^>]+>/g, "");
  results.render = {
    docxBytes: docxBuffer.length,
    documentXmlTextHash: sha(textOnly.slice(0, 100000)),
    textChars: textOnly.length,
    hasCourseTitle: /Course Title/i.test(textOnly),
  };
  const pdfBuffer = await convertDocxBufferToPdf(docxBuffer);
  results.pdf = {
    isPdf: pdfBuffer.slice(0, 5).toString("latin1").startsWith("%PDF"),
    bytes: pdfBuffer.length,
  };

  // ===== 7. LLM analyzation name-overlap (informational) =====
  let llmOverlap = null;
  try {
    const analysisResult = await analysis.analyzeTemplate(DOCX_PATH);
    const freshNames = new Set([
      ...(analysisResult.classification.variables || []).map((v) => v.name),
      ...(analysisResult.classification.loops || []).map((l) => l.name),
    ]);
    const storedNames = new Set([
      ...(stored.variables || []).map((v) => v.name),
      ...(stored.loops || []).map((l) => l.name),
    ]);
    let hit = 0;
    for (const n of storedNames) if (freshNames.has(n)) hit++;
    llmOverlap = {
      storedNames: storedNames.size,
      freshNames: freshNames.size,
      overlap: hit,
      overlapPct: storedNames.size ? Math.round((100 * hit) / storedNames.size) : 0,
      freshOnly: [...freshNames].filter((n) => !storedNames.has(n)).slice(0, 10),
      note: "informational — LLM via relay is not byte-reproducible",
    };
  } catch (e) {
    llmOverlap = { error: String(e.message).slice(0, 150) };
  }
  results.llmOverlap = llmOverlap;

  // ===== report =====
  if (MODE === "capture") {
    fs.writeFileSync(GOLDEN_PATH, JSON.stringify(results, null, 2));
    console.log(`GOLDEN CAPTURED → ${GOLDEN_PATH}`);
    console.log(JSON.stringify(results, (k, v) => (k === "hash" || k === "shapeHash" || k === "documentXmlTextHash" || k === "taggedHash" || k === "lockedFieldsHash" ? v : v), 1).slice(0, 1500));
    process.exit(0);
  }

  const golden = JSON.parse(fs.readFileSync(GOLDEN_PATH, "utf8"));
  const drifts = [];
  const compare = (label, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) drifts.push(label); };
  compare("extraction.hash", results.extraction.hash, golden.extraction?.hash);
  compare("extraction.summary", results.extraction.summary, golden.extraction?.summary);
  if (!results.dbCrossCheck.ok) drifts.push("dbCrossCheck.missingAnchors:" + JSON.stringify(results.dbCrossCheck.missingAnchors));
  compare("compileTransform.taggedHash", results.compileTransform.taggedHash, golden.compileTransform?.taggedHash);
  compare("compileTransform.dbLockedFieldsHash", results.compileTransform.dbLockedFieldsHash, golden.compileTransform?.dbLockedFieldsHash);
  for (const key of Object.keys(results.structureUnits)) {
    compare(`structureUnits.${key}`, results.structureUnits[key], golden.structureUnits?.[key]);
  }
  compare("zodSchema.shape", results.zodSchema.shape, golden.zodSchema?.shape);
  compare("render.documentXmlTextHash", results.render.documentXmlTextHash, golden.render?.documentXmlTextHash);
  compare("render.hasCourseTitle", results.render.hasCourseTitle, golden.render?.hasCourseTitle);
  if (!results.pdf.isPdf) drifts.push("pdf.notPdf");
  if (golden.pdf && Math.abs(results.pdf.bytes - golden.pdf.bytes) / golden.pdf.bytes > 0.2) {
    drifts.push(`pdf.bytes drifted >20%: ${golden.pdf.bytes} → ${results.pdf.bytes}`);
  }
  if (results.llmOverlap && typeof results.llmOverlap.overlapPct === "number") {
    notes.push(`LLM name overlap vs DB: ${results.llmOverlap.overlapPct}% (${results.llmOverlap.overlap}/${results.llmOverlap.storedNames}) — informational`);
    if (results.llmOverlap.overlapPct < 60) notes.push("WARNING: LLM name overlap below 60% — analyzeTemplate classification drifted from DB");
  } else if (results.llmOverlap?.error) {
    notes.push(`LLM overlap check failed (non-gating): ${results.llmOverlap.error}`);
  }

  if (drifts.length > 0) {
    console.log("DRIFT DETECTED:");
    for (const d of drifts) console.log("  -", d);
    for (const n of notes) console.log("  note:", n);
    process.exit(1);
  }
  console.log("ALL GOLDEN CHECKS PASS — templates pipeline behavior unchanged");
  for (const n of notes) console.log("note:", n);
  process.exit(0);
}

main().catch((e) => {
  console.error("BASELINE FATAL:", e?.stack?.split(String.fromCharCode(10)).slice(0, 5).join(" | ") || e?.message);
  process.exit(1);
});
