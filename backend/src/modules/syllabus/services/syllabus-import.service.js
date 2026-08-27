const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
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
const { extractSemanticStructure } = require("../../templates/docx/semantic-extractor");

const execFileAsync = promisify(execFile);
// x2t converts PDFs the docbuilder cannot open directly (open file error 88 on some PDFs).
const X2T_PATH = process.env.X2T_PATH || "/opt/onlyoffice/documentbuilder/x2t";
const X2T_LIB_DIR = process.env.DOCBUILDER_LIB_DIR || "/opt/onlyoffice/documentbuilder";
// Below this serialized length, PDF extraction is considered too thin (textbox-wrapped
// PDFs) and the pdftotext fallback runs instead.
const PDF_FALLBACK_MIN_CHARS = 1000;

function estimateSectionsCharLength(sections) {
  let total = 0;
  for (const s of sections) {
    if (s.type === "paragraph") {
      total += (s.fullText || "").length;
    } else if (s.type === "table") {
      for (const row of s.fullRows || []) total += row.join("").length;
    }
  }
  return total;
}

async function convertPdfToDocx(pdfPath) {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "import-pdf-"));
  const docxPath = path.join(tmpDir, "source.docx");
  try {
    await execFileAsync(X2T_PATH, [pdfPath, docxPath], {
      env: { ...process.env, LD_LIBRARY_PATH: X2T_LIB_DIR },
      timeout: 60000,
      maxBuffer: 10 * 1024 * 1024,
    });
  } catch (err) {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    throw new AppError("Could not extract text from file", 400);
  }
  return { docxPath, tmpDir };
}

async function extractImportedSections(filePath) {
  if (path.extname(filePath).toLowerCase() === ".pdf") {
    const { docxPath, tmpDir } = await convertPdfToDocx(filePath);
    try {
      const result = await extractSemanticStructure(docxPath);
      const sections = Array.isArray(result) ? result : result?.sections;
      if (Array.isArray(sections) && sections.length > 0 && estimateSectionsCharLength(sections) >= PDF_FALLBACK_MIN_CHARS) {
        return sections;
      }
      // Some PDFs (e.g. Word-print, %PDF-1.4) convert to DOCX whose text lives in
      // floating textboxes docbuilder cannot read (0 or near-0 body text). pdftotext
      // (poppler) still yields the full text layer in layout order.
      return await extractPdfTextWithPoppler(filePath);
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  // extractSemanticStructure resolves to { sections: [...] } (wrapper object)
  const result = await extractSemanticStructure(filePath);
  const sections = Array.isArray(result) ? result : result?.sections;
  if (!Array.isArray(sections) || sections.length === 0) {
    throw new AppError("Could not extract text from file", 400);
  }
  return sections;
}

// Fallback: poppler pdftotext -layout -> plain-text "sections" compatible with
// serializeSectionsForLlm (paragraph lines only, no table structure).
async function extractPdfTextWithPoppler(pdfPath) {
  try {
    const { stdout } = await execFileAsync(
      process.env.PDFTOTEXT_PATH || "pdftotext",
      ["-layout", pdfPath, "-"],
      { timeout: 60000, maxBuffer: 20 * 1024 * 1024 },
    );
    const lines = stdout
      .split("\n")
      .map((l) => l.replace(/\s+$/, ""))
      .filter((l) => l.trim().length > 0);
    if (lines.length === 0) {
      throw new AppError("Could not extract text from file", 400);
    }
    return lines.map((text, i) => ({ type: "paragraph", fullText: text, position: i }));
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("Could not extract text from file", 400);
  }
}

function serializeSectionsForLlm(sections) {
  const lines = [];
  for (const s of sections) {
    if (s.type === "paragraph") {
      if (s.fullText) lines.push(s.fullText);
    } else if (s.type === "table" && Array.isArray(s.fullRows)) {
      lines.push("[TABLE]");
      for (const row of s.fullRows) lines.push(row.join(" | "));
    }
  }
  return lines.join("\n").trim();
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

  try {
    const { generateText } = require("ai");
    const model = getVercelModel({
      extraBody: {
        thinking: { type: "disabled" },
        reasoning_effort: "low",
      },
    });
    const result = await generateText({
      model,
      temperature: 0.1,
      maxOutputTokens: 6000,
      system: systemPrompt,
      prompt: userPrompt,
      abortSignal: AbortSignal.timeout(60000),
    });
    const parsed = parseJsonRobust(result.text || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new AppError("AI mapping returned an unreadable response. Please retry the import.", 502);
    }
    const unmapped = normalizeUnmapped(parsed._unmapped);
    const cleanParsed = { ...parsed };
    delete cleanParsed._unmapped;
    const contents = sanitizeMapped(cleanParsed, structure);
    return { contents, unmapped };
  } catch (e) {
    if (e instanceof AppError) throw e;
    const reason = e instanceof Error ? e.message : String(e);
    console.warn("[import] LLM mapping failed:", reason);
    throw new AppError(`AI mapping failed: ${reason}. Please retry the import.`, 502);
  }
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
 * Resolve the latest authoritative course & curriculum metadata from the database,
 * active system settings, and the most recent syllabus for this course.
 * Ensures importing updates metadata fields based on the latest records rather than
 * blindly copying outdated metadata from the imported document.
 */
async function resolveLatestCourseMetadata({ courseId, curriculumId, user }) {
  if (!courseId) return null;

  const [course, curriculumCourse, settings, latestSyllabus] = await Promise.all([
    prisma.courses.findUnique({
      where: { id: courseId },
      include: { classes: true },
    }),
    curriculumId
      ? prisma.curriculumCourse.findUnique({
          where: { curriculumId_courseId: { curriculumId, courseId } },
          select: {
            semester: true,
            yearLevel: true,
            courseDescription: true,
            prerequisites: true,
            instructors: { select: { id: true, name: true, email: true, title: true } },
            curriculum: { select: { id: true, name: true, program: { select: { id: true, name: true } } } },
          },
        })
      : null,
    settingsService.get(),
    prisma.syllabus.findFirst({
      where: {
        courseId,
        ...(curriculumId ? { curriculumId } : {}),
      },
      orderBy: { createdAt: "desc" },
      select: {
        academicYear: true,
        semester: true,
        yearLevel: true,
        contents: true,
        instructors: { select: { id: true, name: true, email: true, title: true } },
      },
    }),
  ]);

  if (!course) return null;

  const academicYear =
    settings?.academicYear ||
    latestSyllabus?.academicYear ||
    `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;

  const semester =
    settings?.semester ||
    curriculumCourse?.semester ||
    latestSyllabus?.semester ||
    "1st Semester";

  const yearLevel =
    Number(curriculumCourse?.yearLevel?.[0]) ||
    latestSyllabus?.yearLevel ||
    1;

  const instructors =
    curriculumCourse?.instructors?.length
      ? curriculumCourse.instructors
      : latestSyllabus?.instructors?.length
      ? latestSyllabus.instructors
      : user?.id
      ? [user]
      : [];

  return {
    course: {
      courseCode: course.courseCode,
      title: course.title,
      units: course.units ? `${course.units} units` : "",
      classes: course.classes || [],
    },
    curriculum: curriculumCourse
      ? {
          courseDescription: curriculumCourse.courseDescription,
          prerequisites: curriculumCourse.prerequisites,
          instructors,
          program: curriculumCourse.curriculum?.program,
        }
      : {
          courseDescription: "",
          prerequisites: "",
          instructors,
          program: null,
        },
    academicYear,
    semester,
    yearLevel,
    latestContents: latestSyllabus?.contents || null,
    latestSyllabus,
  };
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
    } else {
      throw new AppError("Invalid file upload", 400);
    }

    // --- extract sections via OnlyOffice Document Builder (direct, no conversion) ---
    const sections = await extractImportedSections(tmpPath);
    const extracted = serializeSectionsForLlm(sections);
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

    // --- LLM mapping via extracted helper (throws AppError 502 on failure) ---
    const { contents: sanitized, unmapped } = await mapImportedTextToContents({ rawText: extracted, structure });

    // --- build analyzed contents (no DB writes yet) ---
    let base = initializeSyllabusContent(structure);
    for (const [k, v] of Object.entries(sanitized)) base[k] = v;
    delete base._unmapped;
    base = applyStoredDefaultsToContents(base, structure, template.lockedFields || {});

    // Synchronize metadata fields with the latest active system/course records
    const latestMeta = await resolveLatestCourseMetadata({ courseId, curriculumId, user });
    if (latestMeta) {
      base = applyCourseMetadataToContents(base, structure, latestMeta, { overwriteMetadata: true });
    }

    const stats = computeImportStats(structure, base);

    return {
      templateId,
      courseId,
      curriculumId,
      contents: base,
      unmapped,
      stats,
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

  const latestMeta = await resolveLatestCourseMetadata({ courseId, curriculumId, user });
  if (!latestMeta) throw new AppError("Course not found", 404);

  const academicYear = latestMeta.academicYear;
  const semester = latestMeta.semester;
  const yearLevel = latestMeta.yearLevel;

  const existing = await prisma.syllabus.findUnique({
    where: { courseId_curriculumId_academicYear: { courseId, curriculumId, academicYear } },
  });
  if (existing) {
    throw new AppError("A syllabus already exists for this course, curriculum, and academic year", 409);
  }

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
    finalContents = applyCourseMetadataToContents(
      contentsWithPo,
      structure,
      latestMeta,
      { overwriteMetadata: true }
    );
  } catch (_) {
    finalContents = contentsWithPo;
  }

  const assignedInstructorIds = latestMeta.curriculum?.instructors?.map((i) => i.id) ?? [];
  const instructorIds = assignedInstructorIds.length ? assignedInstructorIds : (user?.id ? [user.id] : []);

  const importMeta = contents._importMeta || null;
  const storedContents = importMeta ? { ...finalContents, _importMeta: importMeta } : finalContents;

  const syllabus = await prisma.syllabus.create({
    data: {
      courseId,
      curriculumId,
      templateId,
      academicYear,
      semester,
      yearLevel,
      creatorId: user.id,
      contents: storedContents,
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
 * Direct-to-draft import: analyzes uploaded file and immediately creates
 * the DRAFT syllabus in the database with _importMeta preserved.
 */
async function importAndCreateDraft({ file, body, user }) {
  const analysis = await analyzeImportedFile({ file, body, user });

  const syllabus = await createImportedDraftFromContents({
    templateId: analysis.templateId,
    courseId: analysis.courseId,
    curriculumId: analysis.curriculumId,
    contents: {
      ...analysis.contents,
      _importMeta: {
        unmapped: analysis.unmapped || [],
        stats: analysis.stats || null,
        filename: file?.originalname || "imported-syllabus",
        importedAt: new Date().toISOString(),
      },
    },
    user,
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
  importAndCreateDraft,
  previewImportedContentsPdf,
  mapImportedTextToContents,
  extractImportedSections,
  serializeSectionsForLlm,
};
