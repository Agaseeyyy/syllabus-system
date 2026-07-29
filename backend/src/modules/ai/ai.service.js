const { z } = require("zod");
const {
  getSystemPrompt,
  getSyllabusPrompt,
} = require("./utils/prompts");
const { withRetry } = require("./utils/retry");
const {
  buildGeminiResponseSchema,
  buildJsonShapeGuide,
  buildZodSchema,
  assertSchemaNotEmpty,
  coerceAiStringsFromStructure,
} = require("../templates/utils/ai-template-schema");
const { TERM_WEEKS } = require("../templates/utils/constants");
const { prisma } = require("../../config/db");
const { AppError } = require("../../utils/AppError");
const { generateText } = require("ai");
const { getVercelModel } = require("./llm/client");
const aiQueue = require("./queue");
const bookLookupService = require("../book-lookup/bookLookup.service");

function formatReferenceBooks(books) {
  if (!Array.isArray(books) || books.length === 0) return "";
  return books
    .map((b, i) => {
      const authors = Array.isArray(b.authors)
        ? b.authors.join(", ")
        : b.authors || "";
      const parts = [];
      if (authors) parts.push(authors);
      if (b.year) parts.push(`${b.year}.`);
      parts.push(b.title || "");
      if (b.publisher) parts.push(`. ${b.publisher}`);
      if (b.isbn13) parts.push(`ISBN: ${b.isbn13}`);
      return `${i + 1}. ${parts.filter(Boolean).join(" ")}`;
    })
    .join("\n");
}

async function retrieveReferenceBooks(courseTitle, courseDescription, programNames, limit = 25) {
  const query = [courseTitle, programNames, courseDescription]
    .filter(Boolean)
    .join(" ")
    .slice(0, 600);
  try {
    const results = await bookLookupService.searchBooks({ query, limit, useVector: true });
    return Array.isArray(results) ? results : [];
  } catch (e) {
    console.error("[ai.service] reference book retrieval failed:", e?.message);
    return [];
  }
}

/**
 * Run one full syllabus generation:
 * 1. Resolve course context (from syllabusId or direct course params)
 * 2. Retrieve reference books from vector DB
 * 3. Build schema + prompts
 * 4. Call LLM through queue + retry
 * 5. Validate, verify references, return
 */
async function runSyllabusSuggestion({
  syllabusId,
  mode = "full",
  targetSection,
  includeKeys,
  currentContents,
  instruction,
  courseId,
  courseDescription,
  yearLevel,
  selectedPO,
}) {
  const currentYear = new Date().getFullYear();
  const context = syllabusId
    ? await getSyllabusContext(syllabusId)
    : await getCourseContext({
        courseId,
        courseDescription,
        yearLevel,
        selectedPO,
      });
  const { course, template, effectiveCourseDescription, effectiveSelectedPO } =
    context;

  if (!course) {
    throw new AppError("Course not found", 404);
  }

  if (!effectiveCourseDescription?.trim()) {
    throw new AppError("Course description is required for AI generation", 400);
  }

  if (!Array.isArray(effectiveSelectedPO) || effectiveSelectedPO.length === 0) {
    throw new AppError("Select at least one Program Outcome first", 400);
  }

  const structure = template?.structure;
  if (!structure || typeof structure !== "object") {
    throw new AppError("Syllabus template structure is required for AI generation", 400);
  }

  if (mode === "section" && !targetSection?.trim()) {
    throw new AppError("Section target is required for section generation", 400);
  }

  const schemaOptions = {
    mode,
    targetSection: mode === "section" ? targetSection.trim() : undefined,
    includeKeys,
  };

  const includesReferences = (structure.loops ?? []).some((l) => /reference|resource/i.test(l.name));

  let referenceBookContext = "";
  let retrievedBooks = [];
  if (includesReferences) {
    const programNames = (context.programs ?? []).map((p) => p.name).join(", ");
    retrievedBooks = await retrieveReferenceBooks(
      course?.title,
      effectiveCourseDescription,
      programNames,
      25,
    );
    if (retrievedBooks.length > 0 && retrievedBooks.length < 10) {
      const refLoop = structure.loops.find((l) => /reference/i.test(l.name));
      if (refLoop) {
        refLoop.minRows = retrievedBooks.length;
        refLoop.maxRows = retrievedBooks.length;
      }
    }
    referenceBookContext = formatReferenceBooks(retrievedBooks);
  }

  const responseSchema = buildGeminiResponseSchema(structure, schemaOptions);
  try {
    assertSchemaNotEmpty(responseSchema, mode, schemaOptions.targetSection);
  } catch (error) {
    throw new AppError(error.message ?? "Invalid AI template schema", 400);
  }

  const zodSchema = buildZodSchema(structure, schemaOptions);
  const jsonShapeGuide = buildJsonShapeGuide(structure);

  const programs = context.programs ?? [];
  const onsitePct = Number(process.env.SYLLABUS_ONSITE_PCT) || 70;
  const offsitePct = 100 - onsitePct;
  const mock_curriculum = {
    weeks: TERM_WEEKS,
    programs: programs.map((program) => ({
      name: program.name,
    })),
    yearLevel: context.yearLevel,
    onsitePct,
    offsitePct,
  };

  const systemPrompt = getSystemPrompt({
    mock_curriculum,
    currentYear,
    selectedPO: effectiveSelectedPO,
    jsonShapeGuide:
      mode === "section"
        ? `${jsonShapeGuide}\n\nSECTION MODE: emit only the properties for the focused section (schema is restricted).`
        : jsonShapeGuide,
    referenceBookContext,
  });

  const syllabusPrompt = getSyllabusPrompt({
    mock_curriculum,
    courseTitle: course.title,
    courseDescription: effectiveCourseDescription,
    currentContents,
    instruction,
    targetSection: mode === "section" ? targetSection : undefined,
  });

  const llmModel = getVercelModel();

  const result = await aiQueue.enqueue({
    fn: () =>
      withRetry(() =>
        generateOnce({
          llmModel,
          systemPrompt,
          syllabusPrompt,
          zodSchema,
          structure,
          schemaOptions,
        }),
      ),
  });

  const suggestion =
    mode === "section"
      ? pickSection(result, schemaOptions.targetSection)
      : result;

  const refCheck = verifyGeneratedReferences(suggestion, retrievedBooks);
  if (refCheck.warnings.length > 0) {
    console.warn(`[ai.service] ${refCheck.warnings.length} reference(s) may not be in catalog`);
  }

  return {
    mode,
    targetSection: mode === "section" ? schemaOptions.targetSection : undefined,
    suggestion,
    templateStructure: template?.structure,
    books: retrievedBooks,
    referenceCheck: refCheck,
  };
}

/**
 * Call the LLM with JSON response format, then parse + Zod-validate the output.
 * Low temperature for deterministic structure; 16K tokens for full syllabus output.
 */
async function generateOnce({ llmModel, systemPrompt, syllabusPrompt, zodSchema, structure, schemaOptions }) {
  const result = await generateText({
    model: llmModel,
    system: systemPrompt,
    prompt: syllabusPrompt,
    responseFormat: "json",
    temperature: 0.2,
    maxTokens: 16000,
  });
  const validated = parseAndValidate(result.text, zodSchema, structure, schemaOptions);
  return validated;
}

// Cache keyed by all generation inputs so identical requests skip the LLM call.
// TTL + LRU cap prevents unbounded growth.
const finalSuggestionCache = new Map();
const FINAL_SUGGESTION_TTL_MS = Number(process.env.AI_SUGGESTION_CACHE_TTL_MS) || 6 * 60 * 60 * 1000;
const FINAL_SUGGESTION_MAX_ENTRIES = Number(process.env.AI_SUGGESTION_CACHE_MAX_ENTRIES) || 200;

function finalSuggestionKey({
  syllabusId,
  mode = "full",
  targetSection,
  includeKeys,
  currentContents,
  instruction,
  courseId,
  courseDescription,
  yearLevel,
  selectedPO,
}) {
  const normalizedPO = Array.isArray(selectedPO)
    ? selectedPO.map((p) => String(p).trim()).sort()
    : selectedPO ?? null;

  const subset = {
    syllabusId: syllabusId ?? null,
    courseId: courseId ?? null,
    courseDescription: (courseDescription || "").trim(),
    mode,
    targetSection: mode === "section" ? (targetSection || "").trim() : null,
    includeKeys: (includeKeys ?? []).slice().sort(),
    currentContents: currentContents ?? null,
    instruction: (instruction || "").trim(),
    yearLevel: yearLevel ?? null,
    selectedPO: normalizedPO,
  };
  return JSON.stringify(subset);
}

function getCachedFinalSuggestion(key) {
  const entry = finalSuggestionCache.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.ts > FINAL_SUGGESTION_TTL_MS) {
    finalSuggestionCache.delete(key);
    return undefined;
  }
  return entry.result;
}

function setCachedFinalSuggestion(key, result) {
  if (finalSuggestionCache.size >= FINAL_SUGGESTION_MAX_ENTRIES) {
    const oldestKey = finalSuggestionCache.keys().next().value;
    if (oldestKey !== undefined) finalSuggestionCache.delete(oldestKey);
  }
  finalSuggestionCache.set(key, { result, ts: Date.now() });
}

/**
 * Extract JSON from raw text, coerce string fields, and validate against Zod schema.
 * The LLM sometimes wraps JSON in markdown or adds extra text — strip everything
 * outside the first { … } before parsing. Uses coerceAiStringsFromStructure for
 * type coercion before Zod validation.
 */
function parseAndValidate(rawText, zodSchema, structure, schemaOptions) {
  let cleanText = (rawText || "").trim();
  const firstBrace = cleanText.indexOf("{");
  const lastBrace = cleanText.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1) {
    cleanText = cleanText.substring(firstBrace, lastBrace + 1);
  }

  let parsed;
  try {
    parsed = JSON.parse(cleanText);
  } catch (parseError) {
    console.error("[ai.service] JSON parse failed. Error:", parseError.message, "Raw length:", rawText?.length);
    const err = new AppError("AI returned invalid JSON", 502);
    err.status = "AI_INVALID_JSON";
    throw err;
  }

  try {
    const coerced = coerceAiStringsFromStructure(parsed, structure, schemaOptions);
    return zodSchema.parse(coerced);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new AppError(
        `AI output failed validation: ${error.issues
          .map((issue) =>
            [issue.path.length ? issue.path.join(".") : null, issue.message]
              .filter(Boolean)
              .join(" — "),
          )
          .join("; ")}`,
        502,
      );
    }
    throw error;
  }
}

async function doesCourseExist(courseId) {
  return await prisma.courses.findUnique({
    where: { id: courseId },
    select: { title: true },
  });
}

async function getCourseContext({ courseId, courseDescription, yearLevel, selectedPO }) {
  const course = await doesCourseExist(courseId);

  const template = await prisma.template.findFirst({
    where: { status: "active" },
    select: { structure: true },
  });

  return {
    course,
    template,
    yearLevel,
    programs: [],
    effectiveCourseDescription: courseDescription,
    effectiveSelectedPO: selectedPO,
  };
}

async function getSyllabusContext(syllabusId) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
    select: {
      yearLevel: true,
      selectedProgramOutcomes: true,
      courseId: true,
      curriculumId: true,
      courses: { select: { title: true } },
      template: { select: { structure: true } },
    },
  });

  if (!syllabus) {
    throw new AppError("Syllabus not found", 404);
  }

  let courseDescription = "";
  let programs = [];

  if (syllabus.curriculumId && syllabus.courseId) {
    const curriculumCourse = await prisma.curriculumCourse.findUnique({
      where: {
        curriculumId_courseId: {
          curriculumId: syllabus.curriculumId,
          courseId: syllabus.courseId,
        },
      },
      select: {
        courseDescription: true,
        curriculum: {
          select: {
            program: { select: { name: true } },
          },
        },
      },
    });

    courseDescription = curriculumCourse?.courseDescription ?? "";
    programs = curriculumCourse?.curriculum?.program ? [curriculumCourse.curriculum.program] : [];
  }

  return {
    course: syllabus.courses,
    template: syllabus.template,
    yearLevel: syllabus.yearLevel,
    programs,
    effectiveCourseDescription: courseDescription,
    effectiveSelectedPO: syllabus.selectedProgramOutcomes,
  };
}

function verifyGeneratedReferences(suggestion, retrievedBooks) {
  if (!suggestion || typeof suggestion !== "object") {
    return { verified: 0, unverified: 0, warnings: [] };
  }

  const refStrings = [];
  const walk = (obj, depth = 0) => {
    if (depth > 4 || !obj || typeof obj !== "object") return;
    for (const val of Object.values(obj)) {
      if (Array.isArray(val)) {
        for (const item of val) {
          if (typeof item === "string" && item.length > 20 && /\d{4}/.test(item)) {
            refStrings.push(item);
          } else if (typeof item === "object" && item !== null) {
            walk(item, depth + 1);
          }
        }
      } else if (typeof val === "object" && val !== null) {
        walk(val, depth + 1);
      } else if (typeof val === "string" && val.length > 20 && /\d{4}/.test(val)) {
        refStrings.push(val);
      }
    }
  };
  walk(suggestion);

  if (refStrings.length === 0 || !Array.isArray(retrievedBooks) || retrievedBooks.length === 0) {
    return { verified: 0, unverified: refStrings.length, warnings: [] };
  }

  const normalizedBookTitles = retrievedBooks.map((b) => ({
    original: b,
    normalized: (b.title || "").toLowerCase().replace(/[^a-z0-9]/g, ""),
  }));

  const warnings = [];
  let verified = 0;
  for (const ref of refStrings) {
    const normalizedRef = ref.toLowerCase().replace(/[^a-z0-9]/g, "");
    const match = normalizedBookTitles.some(({ normalized }) =>
      normalizedRef.includes(normalized) || normalized.includes(normalizedRef),
    );
    if (match) {
      verified++;
    } else {
      warnings.push(`Reference not found in catalog: "${ref.slice(0, 120)}"`);
    }
  }

  return { verified, unverified: refStrings.length - verified, warnings };
}

function pickSection(suggestion, targetSection) {
  if (!targetSection) return suggestion;

  if (!Object.prototype.hasOwnProperty.call(suggestion, targetSection)) {
    throw new AppError(
      `AI response did not include template section "${targetSection}"`,
      502,
    );
  }

  return { [targetSection]: suggestion[targetSection] };
}

const MAX_RATE_LIMIT_RETRIES = Number(process.env.AI_MAX_RETRIES) || 2;

async function generateSyllabusSuggestion(params) {
  const cacheKey = finalSuggestionKey(params);
  const cached = getCachedFinalSuggestion(cacheKey);
  if (cached) return cached;

  let lastErr;
  for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt++) {
    try {
      const result = await runSyllabusSuggestion(params);
      setCachedFinalSuggestion(cacheKey, result);
      return result;
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message ?? "").toLowerCase();
      const isTransient = /timeout|timed out|unavailable|internal|5\d\d/i.test(msg);
      if (!isTransient || attempt === MAX_RATE_LIMIT_RETRIES) throw err;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
  throw lastErr;
}

module.exports = {
  generateSyllabusSuggestion,
};
