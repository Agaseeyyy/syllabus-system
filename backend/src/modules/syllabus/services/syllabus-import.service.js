const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { AppError } = require("../../../shared/utils/AppError");
const { prisma } = require("../../../shared/lib/db");
const settingsService = require("../../settings/settings.service");
const { getVercelModel } = require("../../ai/llm/client");
const templateService = require("../../templates/template.service");
const {
  normalizeCurriculumPoCoContents,
} = require("../../templates/structure/rendering");
const { convertDocxBufferToPdf } = require("../../../shared/lib/document-converter");
const {
  initializeSyllabusContent,
  prefillSelectedProgramOutcomesInContents,
  applyCourseMetadataToContents,
} = require("../../templates/structure");

function decodeEntities(s) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

async function extractDocxText(buffer) {
  const JSZip = require("jszip");
  const zip = await JSZip.loadAsync(buffer);
  const entry = zip.file("word/document.xml");
  if (!entry) return "";
  let xml = await entry.async("string");
  xml = xml.replace(/<w:p[^>]*>/g, "\n");
  xml = xml.replace(/<[^>]+>/g, " ");
  xml = decodeEntities(xml);
  return xml.replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim();
}

async function extractPdfText(buffer) {
  let pdfParse = require("pdf-parse");
  if (pdfParse && pdfParse.default) pdfParse = pdfParse.default;
  const data = await pdfParse(buffer);
  return (data.text || "").trim();
}

function parseJsonRobust(text) {
  if (!text || typeof text !== "string") return null;
  let raw = text.trim();
  const codeMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (codeMatch) raw = codeMatch[1].trim();
  try {
    return JSON.parse(raw);
  } catch (_) {}
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");
  if (first !== -1 && last !== -1 && last > first) {
    const slice = raw.slice(first, last + 1);
    try {
      return JSON.parse(slice);
    } catch (_) {}
  }
  return null;
}

function sanitizeMapped(parsed, structure) {
  const out = {};
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    // ensure all keys present as empty
    for (const v of structure.variables || []) out[v.name] = "";
    for (const l of structure.loops || []) out[l.name] = [];
    return out;
  }
  const varNames = new Set((structure.variables || []).map((v) => v.name));
  const loopMap = new Map((structure.loops || []).map((l) => [l.name, l]));
  for (const vn of varNames) {
    const v = parsed[vn];
    out[vn] = typeof v === "string" ? v.slice(0, 4000) : "";
  }
  for (const [ln, loop] of loopMap) {
    const arr = parsed[ln];
    if (!Array.isArray(arr)) {
      out[ln] = [];
      continue;
    }
    const fieldNames = new Set((loop.fields || []).map((f) => f.name));
    const rows = arr
      .slice(0, 50)
      .map((r) => {
        if (!r || typeof r !== "object" || Array.isArray(r)) return null;
        const row = {};
        for (const fn of fieldNames) {
          const val = r[fn];
          row[fn] = typeof val === "string" ? val.slice(0, 2000) : val != null ? String(val).slice(0, 2000) : "";
        }
        // drop unknown keys already (only fieldNames kept)
        return row;
      })
      .filter(Boolean)
      .filter((r) => Object.values(r).some((v) => v && String(v).trim() !== ""));
    const editableCount = (loop.fields || []).filter((f) => !f.locked).length;
    if (editableCount === 0) {
      out[ln] = [];
      continue;
    }
    out[ln] = rows.length ? rows : [];
  }
  return out;
}

/**
 * Normalize the LLM-provided `_unmapped` array into [{heading, excerpt}], capped at 15 items.
 */
function normalizeUnmapped(rawUnmapped) {
  if (!Array.isArray(rawUnmapped)) return [];
  return rawUnmapped
    .slice(0, 15)
    .map((item) => ({
      heading: item && typeof item === "object" && item.heading != null ? String(item.heading).slice(0, 500) : "",
      excerpt: item && typeof item === "object" && item.excerpt != null ? String(item.excerpt).slice(0, 2000) : "",
    }))
    .filter((item) => item.heading.trim() !== "" || item.excerpt.trim() !== "");
}

function normalizeHeadingKey(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/**
 * Deterministic mapper: split the extracted text into "heading -> block" chunks using
 * ALL-CAPS paragraph lines as headings, then match each template variable's label
 * against a heading. Fast, no LLM, always works. Used as a reliable baseline so the
 * import never comes back empty even when the LLM is slow/unavailable.
 */
function mapByHeadings(rawText, structure) {
  const contents = {};
  for (const v of structure.variables || []) contents[v.name] = "";
  for (const l of structure.loops || []) contents[l.name] = [];

  const lines = String(rawText || "")
    .split("\n")
    .map((l) => l.trim());
  if (!lines.length) return contents;

  // Find heading lines (short-ish ALL-CAPS). Keep their line index + text.
  const headings = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l) continue;
    const alpha = l.replace(/[^A-Za-z]/g, "");
    if (l.length < 3 || l.length > 80 || alpha.length < 3) continue;
    if (l !== l.toUpperCase()) continue;
    // avoid treating matrix/table cell headers (DURATION, CO1, CO2...) as sections
    if (/^(CO\d|ILO\d|PEO\d|PO\d|DURATION|WEEK\s?\d)/i.test(l)) continue;
    // skip "label: value" lines (e.g. ": IT EC", "COURSE CODE : BSIT 3") — values, not headings
    if (/^:/.test(l)) continue;
    if (l.endsWith(":")) continue;
    headings.push({ line: i, text: l });
  }

  // label -> variable name lookup (normalized)
  const labelVars = [];
  for (const v of structure.variables || []) {
    const key = normalizeHeadingKey(v.label || v.name);
    if (key) labelVars.push({ name: v.name, key, rawLabel: v.label || v.name });
  }

  // For each variable label, find the heading whose normalized text is closest match.
  const assigned = new Set();
  for (const lv of labelVars) {
    // exact normalized equality first
    let match = headings.find((h) => normalizeHeadingKey(h.text) === lv.key && !assigned.has(h.line));
    // fallback: label is a substring of heading OR heading is substring of label (len>=5)
    if (!match) {
      match = headings.find((h) => {
        if (assigned.has(h.line)) return false;
        const hk = normalizeHeadingKey(h.text);
        if (!hk) return false;
        return (hk.length >= 5 && hk.includes(lv.key)) || (lv.key.length >= 5 && lv.key.includes(hk));
      });
    }
    if (!match) continue;

    // collect content lines until the next heading
    const nextHeading = headings.find((h) => h.line > match.line);
    const end = nextHeading ? nextHeading.line : lines.length;
    const body = lines
      .slice(match.line + 1, end)
      .filter(Boolean)
      .join("\n")
      .trim()
      // strip leading "label: value" artifacts (": IT EC") -> "IT EC"
      .replace(/^[:：]\s*/, "");
    if (body) {
      contents[lv.name] = body.slice(0, 4000);
      assigned.add(match.line);
    }
  }

  return contents;
}

/**
 * Generic LLM mapper: rawText + structure -> { contents: { varName: string, loopName: row[] }, unmapped: [{heading, excerpt}] }
 * No hardcoded section names - purely driven by structure.
 */
async function mapImportedTextToContents({ rawText, structure }) {
  if (!structure || typeof structure !== "object") return { contents: {}, unmapped: [] };
  const truncated = String(rawText || "").slice(0, 30000);
  const emptyContents = (() => {
    const empty = {};
    for (const v of structure.variables || []) empty[v.name] = "";
    for (const l of structure.loops || []) empty[l.name] = [];
    return empty;
  })();
  if (!truncated.trim()) {
    return { contents: emptyContents, unmapped: [] };
  }

  const variables = (structure.variables || []).map((v) => ({ name: v.name, label: v.label || v.name }));
  const loops = (structure.loops || []).map((l) => ({
    name: l.name,
    label: l.label || l.name,
    fields: (l.fields || []).map((f) => ({ name: f.name, label: f.label || f.name })),
  }));

  const systemPrompt =
    "You are a syllabus import assistant. Map the extracted syllabus text onto the template structure.\n" +
    'Return ONLY valid JSON object: { "<variableName>": "string value", "<loopName>": [ { "<fieldName>": "string" }, ... ], "_unmapped": [ { "heading": "section heading or title", "excerpt": "short excerpt of the content" }, ... ] }.\n' +
    "Keep only names from the structure. For variables, extract relevant section text or leave \"\" if not found.\n" +
    "For loops, extract rows found in text, map fields; if no rows found leave empty array.\n" +
    'For "_unmapped", list up to 15 document blocks/headings (e.g. replaced tables, extra sections) whose content did NOT fit any variable or loop field above. If everything mapped onto the structure, use an empty array []. Each item needs a short "heading" and a brief "excerpt" of the skipped content.\n' +
    "Do not add extra keys other than those described. Do not include \"_unmapped\" keys inside loop rows.\n" +
    "Keep values concise but complete (preserve paragraphs). Truncate each string to ~2000 chars.";

  const userPrompt = `Structure:\n${JSON.stringify({ variables, loops }, null, 2)}\n\nExtracted text (truncated to 30000 chars):\n${truncated}\n\nReturn JSON only.`;

  let mappingFailed = false;
  let llmContents = null;
  let llmUnmapped = [];
  try {
    const { generateText } = require("ai");
    const model = getVercelModel();
    let text = "{}";
    try {
      const result = await Promise.race([
        generateText({
          model,
          temperature: 0.1,
          maxOutputTokens: 12000,
          system: systemPrompt,
          prompt: userPrompt,
          abortSignal: AbortSignal.timeout(90000),
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error("LLM timeout")), 90000)),
      ]);
      text = result.text || "{}";
    } catch (e) {
      console.warn("[import] LLM mapping failed or timed out, fallback to raw:", e.message);
      mappingFailed = true;
      text = "{}";
    }
    const parsed = parseJsonRobust(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      mappingFailed = mappingFailed || true;
      llmContents = null;
    } else {
      llmContents = sanitizeMapped(parsed, structure);
      llmUnmapped = normalizeUnmapped(parsed._unmapped);
    }
  } catch (_) {
    mappingFailed = true;
    llmContents = null;
  }

  // Deterministic baseline always runs — guarantees non-empty variables.
  const deterministic = mapByHeadings(truncated, structure);
  const contents = { ...emptyContents, ...deterministic };

  // Merge LLM output on top (fills loops + refines variables when it succeeds).
  if (llmContents) {
    for (const [k, v] of Object.entries(llmContents)) {
      if (Array.isArray(v)) {
        if (v.length) contents[k] = v;
      } else if (typeof v === "string" && v.trim()) {
        contents[k] = v.slice(0, 4000);
      }
    }
  }

  return { contents, unmapped: llmUnmapped, mappingPartial: mappingFailed };
}

/**
 * Compute import stats by diffing mapped contents against the template structure.
 * No hardcoded section names - driven purely by structure definitions.
 */
function computeImportStats(structure, contents) {
  const safeContents = contents && typeof contents === "object" ? contents : {};
  const variables = structure.variables || [];
  const loops = structure.loops || [];
  const fields = variables.length;
  const matched = variables.filter((v) => String(safeContents[v.name] ?? "").trim() !== "").length;
  const tables = loops.length;
  const rows = loops.reduce((sum, l) => {
    const arr = safeContents[l.name];
    return sum + (Array.isArray(arr) ? arr.length : 0);
  }, 0);
  return { fields, matched, tables, rows };
}

function applyStoredDefaultsToContents(contents, structure, lockedFields) {
  const next = { ...contents };
  const variableNames = new Set((structure.variables || []).map((v) => v.name));
  const loopNames = new Set((structure.loops || []).map((l) => l.name));
  for (const [key, value] of Object.entries(lockedFields || {})) {
    if (variableNames.has(key) && next[key] === "") next[key] = value;
    else if (loopNames.has(key) && Array.isArray(value)) next[key] = value;
  }
  return next;
}

/**
 * Phase 1 of import: extract text, auto-detect course/curriculum, LLM-map onto the
 * template structure. Performs NO database writes. Returns the analysis result that
 * the client reviews before committing.
 */
async function analyzeImportedFile({ file, body, user }) {
  if (!file) throw new AppError("File is required (field 'file')", 400);
  const originalname = file.originalname || "upload";
  const ext = path.extname(originalname).toLowerCase();
  if (![".pdf", ".docx"].includes(ext)) throw new AppError("Only .pdf and .docx allowed", 400);
  let courseId = (body.courseId || "").toString().trim() || null;
  let curriculumId = (body.curriculumId || "").toString().trim() || null;
  let templateId = (body.templateId || "").toString().trim() || null;

  if (!templateId) throw new AppError("templateId is required", 400);

  const template = await prisma.template.findFirst({ where: { id: templateId } });
  if (!template) throw new AppError("Template not found", 404);
  if (!template.structure) throw new AppError("Template has no structure extracted", 400);
  const structure = template.structure;

  // --- temp file handling ---
  let buffer;
  let tmpPath = null;
  try {
    if (file.buffer) {
      buffer = file.buffer;
      tmpPath = path.join(os.tmpdir(), `syllabus-import-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
      await fsp.writeFile(tmpPath, buffer);
    } else if (file.path) {
      tmpPath = file.path;
      buffer = await fsp.readFile(tmpPath);
    } else {
      throw new AppError("Invalid file upload", 400);
    }

    // --- extract text ---
    let extracted = "";
    if (ext === ".docx") extracted = await extractDocxText(buffer);
    else extracted = await extractPdfText(buffer);
    extracted = extracted.trim();
    if (!extracted) throw new AppError("Could not extract text from file", 400);
    // --- auto-detect course/curriculum if not provided ---
    if (!courseId || !curriculumId) {
      const codePattern = /\b([A-Z]{2,4})\s*(\d{3,4}[A-Z]?)\b/g;
      const candidates = [];
      const upperText = extracted.toUpperCase();
      let m;
      while ((m = codePattern.exec(upperText)) !== null) {
        const raw = `${m[1]} ${m[2]}`.replace(/\s+/g, " ").trim();
        const compact = `${m[1]}${m[2]}`.replace(/\s+/g, "");
        candidates.push(raw);
        candidates.push(compact);
        if (candidates.length > 10) break;
      }
      const uniqCandidates = [...new Set(candidates)];
      let detectedCourse = null;
      for (const c of uniqCandidates) {
        try {
          detectedCourse = await prisma.courses.findFirst({
            where: { courseCode: { equals: c, mode: "insensitive" } },
            select: { id: true, courseCode: true },
          });
          if (detectedCourse) break;
          const alt = c.includes(" ") ? c.replace(/\s/g, "") : c.replace(/([A-Z]+)(\d)/, "$1 $2");
          if (alt !== c) {
            detectedCourse = await prisma.courses.findFirst({
              where: { courseCode: { equals: alt, mode: "insensitive" } },
              select: { id: true, courseCode: true },
            });
            if (detectedCourse) break;
          }
        } catch (_) {}
      }
      if (!courseId && detectedCourse) courseId = detectedCourse.id;
      if (!courseId && user && user.id) {
        try {
          const assigned = await prisma.curriculumCourse.findFirst({
            where: { instructors: { some: { id: user.id } } },
            select: { courseId: true, curriculumId: true },
            orderBy: { courseId: "asc" },
          });
          if (assigned) {
            courseId = assigned.courseId;
            if (!curriculumId) curriculumId = assigned.curriculumId;
          }
        } catch (_) {}
      }
      if (!courseId) {
        try {
          const firstCourse = await prisma.courses.findFirst({
            select: { id: true },
            orderBy: { createdAt: "asc" },
          });
          if (firstCourse) courseId = firstCourse.id;
        } catch (_) {}
      }
      if (courseId && !curriculumId) {
        try {
          const cc = await prisma.curriculumCourse.findFirst({
            where: { courseId },
            select: { curriculumId: true },
            orderBy: { curriculumId: "asc" },
          });
          if (cc) curriculumId = cc.curriculumId;
          else {
            const anyCC = await prisma.curriculumCourse.findFirst({
              select: { curriculumId: true },
              orderBy: { curriculumId: "asc" },
            });
            if (anyCC) curriculumId = anyCC.curriculumId;
          }
        } catch (_) {}
      }
    }
    if (!courseId || !curriculumId) throw new AppError("Could not auto-detect course/curriculum. Please select them.", 400);

    // --- LLM mapping via extracted helper ---
    const { contents: sanitized, unmapped, mappingPartial } = await mapImportedTextToContents({ rawText: extracted, structure });

    // --- build analyzed contents (no DB writes yet) ---
    let base = initializeSyllabusContent(structure);
    for (const [k, v] of Object.entries(sanitized)) base[k] = v;
    delete base._unmapped;
    base = applyStoredDefaultsToContents(base, structure, template.lockedFields || {});

    const stats = computeImportStats(structure, base);

    return {
      templateId,
      courseId,
      curriculumId,
      contents: base,
      unmapped,
      stats,
      mappingPartial: Boolean(mappingPartial),
    };
  } finally {
    if (tmpPath) {
      try {
        if (fs.existsSync(tmpPath) && tmpPath.includes(os.tmpdir())) await fsp.unlink(tmpPath);
      } catch (_) {}
      try {
        if (file && file.path && file.path !== tmpPath && fs.existsSync(file.path) && file.path.includes(os.tmpdir()))
          await fsp.unlink(file.path);
      } catch (_) {}
    }
  }
}

/**
 * Phase 2 of import: take client-reviewed contents and create the DRAFT syllabus row.
 * Re-sanitizes contents against the template structure, then runs the standard draft
 * creation tail (metadata enrichment, duplicate check, creation).
 */
async function createImportedDraftFromContents({ templateId, courseId, curriculumId, contents, user }) {
  templateId = (templateId || "").toString().trim() || null;
  courseId = (courseId || "").toString().trim() || null;
  curriculumId = (curriculumId || "").toString().trim() || null;

  if (!templateId) throw new AppError("templateId is required", 400);
  if (!courseId || !curriculumId) throw new AppError("courseId and curriculumId are required", 400);
  if (!contents || typeof contents !== "object" || Array.isArray(contents)) throw new AppError("contents object is required", 400);

  const template = await prisma.template.findFirst({ where: { id: templateId } });
  if (!template) throw new AppError("Template not found", 404);
  if (!template.structure) throw new AppError("Template has no structure extracted", 400);
  const structure = template.structure;

  // strip the reserved analysis key before sanitizing (sanitizer drops unknown keys anyway)
  const incoming = { ...contents };
  delete incoming._unmapped;

  const sanitized = sanitizeMapped(incoming, structure);

  let base = initializeSyllabusContent(structure);
  for (const [k, v] of Object.entries(sanitized)) base[k] = v;
  base = applyStoredDefaultsToContents(base, structure, template.lockedFields || {});

  const course = await prisma.courses.findUnique({ where: { id: courseId }, select: { courseCode: true, title: true, units: true } });
  if (!course) throw new AppError("Course not found", 404);
  const curriculumCourse = await prisma.curriculumCourse.findUnique({
    where: { curriculumId_courseId: { curriculumId, courseId } },
    select: {
      semester: true,
      yearLevel: true,
      courseDescription: true,
      prerequisites: true,
      instructors: { select: { id: true, name: true, email: true, title: true } },
      curriculum: { select: { id: true, name: true, program: { select: { id: true, name: true } } } },
    },
  });

  const settings = await settingsService.get();
  const academicYear = `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`.length
    ? settings.academicYear || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`
    : "";

  const existing = await prisma.syllabus.findUnique({ where: { courseId_curriculumId_academicYear: { courseId, curriculumId, academicYear } } });
  if (existing) throw new AppError("A syllabus already exists for this course, curriculum, and academic year", 409);

  const semester = curriculumCourse?.semester || "1st Semester";
  const yearLevel = Number(curriculumCourse?.yearLevel?.[0]) || 1;

  let resolvedPOs = [];
  try {
    const { findProgramOutcomesInLockedFields } = require("../../templates/utils/parse-program-outcomes");
    findProgramOutcomesInLockedFields(template.lockedFields);
  } catch (_) {}

  let contentsWithPo = base;
  try {
    contentsWithPo = prefillSelectedProgramOutcomesInContents(base, structure, resolvedPOs);
  } catch (_) {}

  let finalContents = contentsWithPo;
  try {
    finalContents = applyCourseMetadataToContents(contentsWithPo, structure, {
      course: { courseCode: course.courseCode, title: course.title, units: course.units + " units" },
      curriculum: curriculumCourse
        ? {
            courseDescription: curriculumCourse.courseDescription,
            prerequisites: curriculumCourse.prerequisites,
            instructors: curriculumCourse.instructors,
            program: curriculumCourse.curriculum?.program,
          }
        : null,
      academicYear,
      semester,
      yearLevel,
    });
  } catch (_) {
    finalContents = contentsWithPo;
  }

  const assignedInstructorIds = curriculumCourse?.instructors?.map((i) => i.id) ?? [];
  const instructorIds = assignedInstructorIds.length ? assignedInstructorIds : [user.id];

  const syllabus = await prisma.syllabus.create({
    data: {
      courseId,
      curriculumId,
      templateId,
      academicYear,
      semester,
      yearLevel,
      creatorId: user.id,
      contents: finalContents,
      selectedProgramOutcomes: resolvedPOs,
      instructors: { connect: instructorIds.map((id) => ({ id })) },
    },
    include: {
      instructors: { select: { id: true, name: true } },
      curriculum: { select: { id: true, name: true } },
      courses: { select: { courseCode: true, title: true } },
    },
  });

  return syllabus;
}

/**
 * Pre-commit PDF preview for the import review screen. No syllabus row exists yet,
 * so render straight from the template + client-provided contents.
 */
async function previewImportedContentsPdf({ templateId, contents }) {
  if (!templateId || typeof templateId !== "string") throw new AppError("templateId is required", 400);
  if (!contents || typeof contents !== "object" || Array.isArray(contents)) {
    throw new AppError("contents object is required", 400);
  }
  const template = await prisma.template.findFirst({ where: { id: templateId }, select: { structure: true, name: true } });
  if (!template) throw new AppError("Template not found", 404);

  const { buffer } = await templateService.generateTemplateDocument(
    templateId,
    normalizeCurriculumPoCoContents(contents, template.structure),
  );
  return {
    buffer: await convertDocxBufferToPdf(buffer),
    filename: `${template.name.replace(/\s+/g, "_")}-import-preview.pdf`,
  };
}

module.exports = {
  analyzeImportedFile,
  createImportedDraftFromContents,
  previewImportedContentsPdf,
  mapImportedTextToContents,
};