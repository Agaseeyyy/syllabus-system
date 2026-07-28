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
const { generateObject, generateText, tool } = require("ai");
const { getVercelModel, resolveModelName, buildProviderCandidates, resolveCandidateModel } = require("./llm/client");
const { setTpmCapForModel } = require("./queue");
const aiQueue = require("./queue");
const bookLookupService = require("../book-lookup/bookLookup.service");
const { lookupBookFunctionDeclaration } = require("../book-lookup/integrations/ai-tool-definition");
const { DEFAULT_MAX_RESULTS, MAX_MAX_RESULTS } = require("../book-lookup/utils/constants");
const ragService = require("../book-lookup/infrastructure/rag");


// Convert lookupBookFunctionDeclaration to OpenAI tools format
const lookupBookTool = {
  type: "function",
  function: {
    name: lookupBookFunctionDeclaration.name,
    description: lookupBookFunctionDeclaration.description,
    parameters: lookupBookFunctionDeclaration.parameters,
  },
};

const toolArgsSchema = z.object({
  query: z.string(),
  maxResults: z.number().int().min(1).max(MAX_MAX_RESULTS).optional(),
  topic: z.string().optional(),
  subtopic: z.string().optional(),
  subtopics: z.string().optional(),
  year: z.string().optional(),
  authors: z.string().optional(),
  publisher: z.string().optional(),
  isbn: z.string().optional(),
  "ISBN-13": z.string().optional(),
  title: z.string().optional(),
});

function formatReferenceBooks(books) {
  if (!Array.isArray(books) || books.length === 0) return "";
  return books
    .map((b, i) => {
      const authors = Array.isArray(b.authors)
        ? b.authors.join(", ")
        : b.authors || "";
      const parts = [];
      if (authors) parts.push(authors);
      if (b.year) parts.push(`(${b.year})`);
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

function generationIncludesReferences(structure, schemaOptions) {
  const refLoop = (structure.loops ?? []).find((l) => /reference|resource/i.test(l.name));
  if (!refLoop) return false;
  const { mode, targetSection, includeKeys } = schemaOptions;
  if (mode === "section") return targetSection === refLoop.name;
  if (mode === "segment") return includeKeys?.includes(refLoop.name);
  return true;
}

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
  withBookLookup = false,
}) {
  const currentYear = new Date().getFullYear();
  const orchestratorProvider = process.env.ORCHESTRATOR_PROVIDER || process.env.LLM_PROVIDER_ORCHESTRATOR || process.env.LLM_PROVIDER || "google";
  const workerProvider = process.env.WORKER_PROVIDER || process.env.LLM_PROVIDER_WORKER || process.env.LLM_PROVIDER || "google";

  const isSegmentWorker = mode === "segment" && (includeKeys?.includes("teaching_learning_matrix") || includeKeys?.includes("references"));
  const role = isSegmentWorker ? "worker" : "orchestrator";
  const primaryProvider = isSegmentWorker ? workerProvider : orchestratorProvider;

  // Ordered provider candidates for this role. The orchestrator role appends a
  // configured backup provider (AI_ORCHESTRATOR_FALLBACK_PROVIDER) so a fully
  // quota-exhausted primary degrades to the backup instead of failing outright.
  // The worker role stays single-provider by design.
  const providerCandidates = buildProviderCandidates(role, primaryProvider);
  const primaryIsLocal = primaryProvider === "local";
  const primaryIsGroq = primaryProvider === "groq";
  const primaryEffectiveWithBookLookup = (primaryIsLocal || primaryIsGroq) ? false : withBookLookup;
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
    throw new AppError(
      "Syllabus template structure is required for AI generation",
      400,
    );
  }

  if (mode === "full" && (primaryIsLocal || primaryIsGroq)) {
    return await generateOutlineFirst({
      syllabusId,
      instruction,
      courseId,
      courseDescription,
      yearLevel,
      selectedPO,
      currentContents,
      withBookLookup,
    });
  }

  if (mode === "section" && !targetSection?.trim()) {
    throw new AppError(
      "Section target is required for section generation",
      400,
    );
  }

  const schemaOptions = {
    mode,
    targetSection: mode === "section" ? targetSection.trim() : undefined,
    includeKeys,
  };

  const includesReferences = generationIncludesReferences(structure, schemaOptions);
  // Pre-compute server-side reference books once (provider-independent). They are
  // injected into the prompt for any candidate provider that cannot call tools;
  // the Google/Gemini tool path discovers references itself via generateWithBookLookup.
  let serverSideReferenceBooks = "";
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
    serverSideReferenceBooks = formatReferenceBooks(retrievedBooks);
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

  let systemPrompt = getSystemPrompt({
    mock_curriculum,
    currentYear,
    selectedPO: effectiveSelectedPO,
    jsonShapeGuide:
      mode === "section"
        ? `${jsonShapeGuide}\n\nSECTION MODE: emit only the properties for the focused section (schema is restricted).`
        : jsonShapeGuide,
    withBookLookup: primaryEffectiveWithBookLookup,
    referenceBookContext: "",
  });

  // Thinking is enabled for local provider

  const syllabusPrompt = getSyllabusPrompt({
    mock_curriculum,
    courseTitle: course.title,
    courseDescription: effectiveCourseDescription,
    currentContents,
    instruction,
    targetSection: mode === "section" ? targetSection : undefined,
  });

  // Try each provider candidate in order. On a quota-exhausted / hard provider
  // failure (non-retryable), advance to the next candidate instead of failing.
  // Key + model rotation still advance per attempt via resolveCandidateModel /
  // getVercelModel. The worker role yields a single candidate, so this degrades
  // to the original single-provider behavior.
  let lastError;
  for (const candidate of providerCandidates) {
    const activeProvider = candidate.provider;
    const isLocal = activeProvider === "local";
    const isGroq = activeProvider === "groq";
    const effectiveWithBookLookup = (isLocal || isGroq) ? false : withBookLookup;

    const resolvedModel = resolveCandidateModel(role, candidate);
    const llmModel = getVercelModel(activeProvider, resolvedModel, role);

    // Ground references server-side for providers that cannot call tools; the
    // tool-capable path (generateWithBookLookup) discovers them itself.
    const systemPromptForProvider =
      effectiveWithBookLookup || !serverSideReferenceBooks
        ? systemPrompt
        : `${systemPrompt}\n\nPROVIDED REFERENCE BOOKS (cite ONLY from this list; do not invent others):\n${serverSideReferenceBooks}\n`;

    try {
      const result = await aiQueue.enqueue({
        provider: role,
        weight: estimateGenerationTokens({ courseDescription, currentContents, instruction, mode }),
        model: resolvedModel,
        fn: () =>
          withRetry(() =>
            effectiveWithBookLookup
              ? generateWithBookLookup({
                  llmModel,
                  activeProvider,
                  systemPrompt: systemPromptForProvider,
                  syllabusPrompt,
                  responseSchema,
                  zodSchema,
                  structure,
                  schemaOptions,
                  courseTitle: course.title,
                  courseDescription: effectiveCourseDescription,
                })
              : generateOnce({
                  llmModel,
                  activeProvider,
                  systemPrompt: systemPromptForProvider,
                  syllabusPrompt,
                  responseSchema,
                  zodSchema,
                  structure,
                  schemaOptions,
                }),
          ),
      });

      const suggestion =
        mode === "section"
          ? pickSection(result.text, schemaOptions.targetSection)
          : result.text;

      const refCheck = verifyGeneratedReferences(suggestion, retrievedBooks);
      if (refCheck.warnings.length > 0) {
        console.warn(`[ai.service] ${refCheck.warnings.length} reference(s) may not be in catalog`);
      }

      return {
        mode,
        targetSection: mode === "section" ? schemaOptions.targetSection : undefined,
        suggestion,
        sources: result.sources,
        templateStructure: template?.structure,
        usedBookLookup: Boolean(result.usedBookLookup),
        books: result.books ?? [],
        referenceCheck: refCheck,
      };
    } catch (err) {
      lastError = err;
      // Request-level / validation errors won't be fixed by another provider;
      // surface immediately. Otherwise (quota exhausted, provider hard failure)
      // fall through to the next candidate provider.
      if (!isProviderFallbackError(err)) throw err;
      console.warn(
        `[ai.service] orchestrator provider "${activeProvider}" failed ` +
          `(${err?.statusCode ?? err?.status ?? err?.message}); trying next candidate.`,
      );
    }
  }

  throw lastError ?? new AppError("All AI providers failed", 502);
}

async function generateOnce({
  llmModel,
  activeProvider,
  systemPrompt,
  syllabusPrompt,
  zodSchema,
  structure,
  schemaOptions,
}) {
  const isGemini = llmModel.provider?.includes("google");

  if (!isGemini) {
    const generateJson = (prompt) =>
      generateText({
        model: llmModel,
        system: systemPrompt,
        prompt,
        responseFormat: "json",
        temperature: activeProvider === "local" ? 0.7 : 0.2,
        maxTokens: activeProvider === "groq" ? 8192 : 16000,
      });

    let result = await generateJson(syllabusPrompt);
    try {
      const validated = parseAndValidate(result.text, zodSchema, structure, schemaOptions);
      // Auto-tune the model's TPM bucket from the provider's rate-limit header,
      // so the cap tracks the real account-tier limit (env override still wins).
      const cap = Number(result.response?.headers?.["x-ratelimit-limit-tokens"]);
      if (cap > 0) setTpmCapForModel(llmModel.modelId, cap);
      return { text: validated, sources: [], usedBookLookup: false, books: [] };
    } catch (validationError) {
      // Capture the TPM cap from the failed attempt.
      const cap = Number(result.response?.headers?.["x-ratelimit-limit-tokens"]);
      if (cap > 0) setTpmCapForModel(llmModel.modelId, cap);

      // Self-healing: ONE correction pass. Feed the validation error back to
      // the model with the same schema and re-validate. If it still fails, the
      // re-validation below throws and propagates as before.
      const correctionPrompt =
        `${syllabusPrompt}\n\n` +
        `Your previous response failed validation with this error:\n` +
        `${validationError.message}\n\n` +
        `Correct the output and return valid JSON only, matching the required schema exactly.`;

      const retryResult = await generateJson(correctionPrompt);
      const retryCap = Number(retryResult.response?.headers?.["x-ratelimit-limit-tokens"]);
      if (retryCap > 0) setTpmCapForModel(llmModel.modelId, retryCap);

      const validated = parseAndValidate(
        retryResult.text,
        zodSchema,
        structure,
        schemaOptions,
      );
      return { text: validated, sources: [], usedBookLookup: false, books: [] };
    }
  }

  try {
    const result = await generateObject({
      model: llmModel,
      schema: zodSchema,
      system: systemPrompt,
      prompt: syllabusPrompt,
      temperature: 0.2,
      maxTokens: 16000,
    });
    // Auto-tune the model's TPM bucket from the provider's rate-limit header,
    // so the cap tracks the real account-tier limit (env override still wins).
    const cap = Number(result.response?.headers?.["x-ratelimit-limit-tokens"]);
    if (cap > 0) setTpmCapForModel(llmModel.modelId, cap);

    return { text: result.object, sources: [], usedBookLookup: false, books: [] };
  } catch (objectError) {
    // generateObject enforces the schema itself and throws on invalid output.
    // Capture any TPM cap present on the failed response (best-effort), then
    // attempt ONE self-healing correction with the error injected into the
    // prompt. We keep using generateObject (no downgrade to generateText).
    const failedCap = Number(objectError?.response?.headers?.["x-ratelimit-limit-tokens"]);
    if (failedCap > 0) setTpmCapForModel(llmModel.modelId, failedCap);

    const correctionPrompt =
      `${syllabusPrompt}\n\n` +
      `Your previous response failed schema validation with this error:\n` +
      `${objectError?.message ?? ""}\n\n` +
      `Correct the output and return JSON that matches the required schema exactly.`;

    const retryResult = await generateObject({
      model: llmModel,
      schema: zodSchema,
      system: systemPrompt,
      prompt: correctionPrompt,
      temperature: 0.2,
      maxTokens: 16000,
    });
    const retryCap = Number(retryResult.response?.headers?.["x-ratelimit-limit-tokens"]);
    if (retryCap > 0) setTpmCapForModel(llmModel.modelId, retryCap);

    return { text: retryResult.object, sources: [], usedBookLookup: false, books: [] };
  }
}

// Cache of books discovered by the orchestrator's Phase-1 tool run, keyed by
// course. A hit lets us skip the extra orchestrator call, halving Gemma usage.
const bookDiscoveryCache = new Map(); // key -> { books, ts }
const BOOK_DISCOVERY_TTL_MS = Number(process.env.AI_BOOK_CACHE_TTL_MS) || 6 * 60 * 60 * 1000;

function bookDiscoveryKey(title, description) {
  return `${(title || "").trim().toLowerCase()}::${(description || "").trim().toLowerCase()}`;
}

function getCachedBookDiscovery(key) {
  const entry = bookDiscoveryCache.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.ts > BOOK_DISCOVERY_TTL_MS) {
    bookDiscoveryCache.delete(key);
    return undefined;
  }
  return entry.books;
}

function setCachedBookDiscovery(key, books) {
  bookDiscoveryCache.set(key, { books: [...books], ts: Date.now() });
}

// Cache of fully generated syllabus suggestions, keyed by the meaningful
// generation inputs. A hit returns the cached result synchronously so the
// caller (and the async job store) gets an instant response for repeated
// generations with identical inputs. TTL + LRU-ish cap keep memory bounded.
const finalSuggestionCache = new Map(); // key -> { result, ts }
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
  withBookLookup = false,
}) {
  const isSegmentWorker =
    mode === "segment" &&
    (includeKeys?.includes("teaching_learning_matrix") ||
      includeKeys?.includes("references"));
  const role = isSegmentWorker ? "worker" : "orchestrator";
  const resolvedModel = resolveModelName(role);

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
    withBookLookup: Boolean(withBookLookup),
    resolvedModel,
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

async function generateWithBookLookup({
  llmModel,
  activeProvider,
  systemPrompt,
  syllabusPrompt,
  zodSchema,
  structure,
  schemaOptions,
  courseTitle,
  courseDescription,
}) {
  const executedBooks = [];
  const booksMap = new Map();

  const supportsToolCalling = activeProvider === "google" || activeProvider === "gemini";

  // Phase 1 — let the orchestrator dynamically query the vector DB via the
  // lookup_book tool. We only care about the books it discovers; its final text
  // is ignored because Gemma ends on a tool call and emits no structured output.
  // The discovered set is stable per course, so cache it and skip this whole
  // step (and its extra orchestrator call) on a hit.
  const cacheKey = bookDiscoveryKey(courseTitle, courseDescription);
  const cachedBooks = getCachedBookDiscovery(cacheKey);
  if (cachedBooks) {
    executedBooks.push(...cachedBooks);
  } else if (supportsToolCalling) {
    let ragContext = "";
    try {
      const chunks = await ragService.searchChunks(
        `${courseTitle} ${courseDescription}`,
        { limit: 5, minSimilarity: 0.3 },
      );
      if (chunks.length > 0) {
        ragContext = "\n\n## Relevant Book Content\n" +
          chunks.map((c) =>
            `### ${c.bookTitle} (chunk ${c.chunkIndex})\n${c.content}`
          ).join("\n\n");
      }
    } catch (_) {}

    const enrichedPrompt = ragContext
      ? `${syllabusPrompt}\n\nUse the following book content as reference for creating the syllabus:${ragContext}`
      : syllabusPrompt;

    try {
      const phase1 = await generateText({
        model: llmModel,
        system: systemPrompt,
        prompt: enrichedPrompt,
        temperature: 0.2,
        maxSteps: 5,
        tools: {
          lookup_book: tool({
            description: lookupBookFunctionDeclaration.description,
            parameters: toolArgsSchema,
            execute: async ({ query, maxResults, topic, subtopic, subtopics, authors, publisher, year, isbn, "ISBN-13": isbn13, title }) => {
              try {
                const searchTerms = [
                  query,
                  topic,
                  subtopic,
                  subtopics,
                  authors,
                  publisher,
                  year,
                  isbn,
                  isbn13,
                  title,
                ].filter(Boolean).join(" ").trim() || `${courseTitle} ${courseDescription}`;

                const foundBooks = await bookLookupService.searchBooks({
                  query: searchTerms,
                  limit: maxResults ?? DEFAULT_MAX_RESULTS,
                });
                for (const book of foundBooks) {
                  const key = book.isbn13 || book.title;
                  if (!booksMap.has(key)) {
                    booksMap.set(key, book);
                    executedBooks.push(book);
                  }
                }
                return { books: foundBooks };
              } catch (e) {
                console.error("[ai.service] lookup_book tool execution failed:", e);
                return { error: "Tool execution failed" };
              }
            },
          }),
        },
      });
      if (executedBooks.length > 0) setCachedBookDiscovery(cacheKey, executedBooks);
    } catch (e) {
      console.warn("[ai.service] orchestrator tool-discovery step failed:", e?.message);
    } finally {
      // Auto-tune the model's TPM bucket from the provider's rate-limit header.
      const cap = Number(phase1?.response?.headers?.["x-ratelimit-limit-tokens"]);
      if (cap > 0) setTpmCapForModel(llmModel.modelId, cap);
    }
  }

  // Phase 2 — generate the structured syllabus reliably, grounding references on
  // the books discovered via tools (falling back to server-side retrieval).
  let referenceBookContext = formatReferenceBooks(executedBooks);
  if (!referenceBookContext) {
    const retrieved = await retrieveReferenceBooks(courseTitle, courseDescription, "", 25);
    referenceBookContext = formatReferenceBooks(retrieved);
    if (retrieved.length > 0 && retrieved.length < 10) {
      const refLoop = structure.loops.find((l) => /reference/i.test(l.name));
      if (refLoop) {
        refLoop.minRows = retrieved.length;
        refLoop.maxRows = retrieved.length;
      }
    }
  }

  const groundedSystemPrompt = referenceBookContext
    ? `${systemPrompt}\n\nPROVIDED REFERENCE BOOKS (cite ONLY from this list; do not invent others):\n${referenceBookContext}\n`
    : systemPrompt;

  const result = await generateOnce({
    llmModel,
    activeProvider,
    systemPrompt: groundedSystemPrompt,
    syllabusPrompt,
    zodSchema,
    structure,
    schemaOptions,
  });

  return {
    text: result.text,
    sources: result.sources,
    usedBookLookup: executedBooks.length > 0,
    books: executedBooks,
  };
}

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
    console.error("[ai.service] JSON parse failed. Error:", parseError.message, "Raw text:", rawText);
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

async function getCourseContext({
  courseId,
  courseDescription,
  yearLevel,
  selectedPO,
}) {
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

async function generateOutlineFirst(params) {
  const { syllabusId, instruction, courseId, courseDescription, yearLevel, selectedPO, currentContents, withBookLookup } = params;

  // 1. Get the template structure first to see what keys exist
  const context = syllabusId
    ? await getSyllabusContext(syllabusId)
    : await getCourseContext({ courseId, courseDescription, yearLevel, selectedPO });
  const { template } = context;
  const structure = template?.structure;

  if (!structure || typeof structure !== "object") {
    throw new AppError("Syllabus template structure is required for AI generation", 400);
  }

  // Identify variable names and loops
  const varNames = (structure.variables ?? []).filter((v) => v && !v.locked).map((v) => v.name);
  const loopNames = (structure.loops ?? []).map((l) => l.name);

  // Segment 1: Skeleton (Variables + Outcomes)
  const segment1Keys = [...varNames];
  if (loopNames.includes("curriculum_framework")) {
    segment1Keys.push("curriculum_framework");
  }
  console.log("[Outline-First] Generating Segment 1 (Skeleton)...");
  const seg1Result = await generateSyllabusSuggestion({
    ...params,
    mode: "segment",
    includeKeys: segment1Keys,
  });

  // Segment 2: Matrix (Week-by-week)
  const segment2Keys = [];
  if (loopNames.includes("teaching_learning_matrix")) {
    segment2Keys.push("teaching_learning_matrix");
  }

  let seg2Result = { suggestion: {} };
  if (segment2Keys.length > 0) {
    console.log("[Outline-First] Generating Segment 2 (Matrix)...");
    const mergedContents = {
      ...(currentContents ?? {}),
      ...seg1Result.suggestion,
    };
    seg2Result = await generateSyllabusSuggestion({
      ...params,
      mode: "segment",
      includeKeys: segment2Keys,
      currentContents: mergedContents,
    });
  }

  // Segment 3: Resources (References, grading, tools, requirements)
  const segment3Keys = loopNames.filter(
    (name) => name !== "curriculum_framework" && name !== "teaching_learning_matrix"
  );

  let seg3Result = { suggestion: {} };
  if (segment3Keys.length > 0) {
    console.log("[Outline-First] Generating Segment 3 (Resources)...");
    const mergedContents = {
      ...(currentContents ?? {}),
      ...seg1Result.suggestion,
      ...seg2Result.suggestion,
    };
    seg3Result = await generateSyllabusSuggestion({
      ...params,
      mode: "segment",
      includeKeys: segment3Keys,
      currentContents: mergedContents,
    });
  }

  // Combine suggestions
  const finalSuggestion = {
    ...seg1Result.suggestion,
    ...seg2Result.suggestion,
    ...seg3Result.suggestion,
  };

  // Run reference verification on the combined suggestion
  let referenceCheck = { verified: 0, unverified: 0, warnings: [] };
  if (structure.loops?.some((l) => /reference|resource/i.test(l.name))) {
    const programNames = (context.programs ?? []).map((p) => p.name).join(", ");
    const retrieved = await retrieveReferenceBooks(
      context.course?.title,
      context.effectiveCourseDescription || courseDescription,
      programNames,
      25,
    );
    referenceCheck = verifyGeneratedReferences(finalSuggestion, retrieved);
    if (referenceCheck.warnings.length > 0) {
      console.warn(`[ai.service] ${referenceCheck.warnings.length} reference(s) may not be in catalog`);
    }
  }

  return {
    mode: "full",
    suggestion: finalSuggestion,
    sources: [
      ...(seg1Result.sources ?? []),
      ...(seg2Result.sources ?? []),
      ...(seg3Result.sources ?? []),
    ],
    templateStructure: structure,
    usedBookLookup: false,
    books: [
      ...(seg1Result.books ?? []),
      ...(seg2Result.books ?? []),
      ...(seg3Result.books ?? []),
    ],
    referenceCheck,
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

function estimateGenerationTokens(params) {
  const desc = params.courseDescription || "";
  const cur = params.currentContents ? JSON.stringify(params.currentContents) : "";
  const instr = params.instruction || "";
  const inputTokens = 1500 + Math.ceil((desc.length + cur.length + instr.length) / 4);
  const outputTokens = params.mode === "full" ? 6000 : 2500;
  return inputTokens + outputTokens;
}

function isRateLimitError(err) {
  const status = err?.statusCode ?? err?.status ?? err?.response?.status;
  if (status === 429) return true;
  return /rate.?limit|quota|too many requests|\b429\b/i.test(err?.message || "");
}

// Whether a generation failure should trigger the orchestrator fallback chain
// (try the next candidate provider) rather than surface immediately.
// Request-level / validation errors are not provider-specific, so they are
// re-thrown; quota-exhausted and hard provider failures fall through.
function isProviderFallbackError(err) {
  if (!err) return false;
  if (err instanceof AppError) {
    const s = err.statusCode ?? err.status;
    if (s === 400 || s === 404 || s === 502) return false; // bad request / not found / bad AI output
  }
  if (err?.status === "AI_INVALID_JSON") return false;
  const status = err.statusCode ?? err.status;
  if (status === 429) return true; // provider-side rate limit
  if (err?.retryable === false) return true; // queue daily budget exhausted
  if (typeof status === "number" && status >= 500 && status < 600) return true;
  // Provider-side quota/timeout/resource-exhausted signals.
  const msg = String(err?.message ?? "");
  if (/quota|rate.?limit|\b429\b|too many requests|RESOURCE_EXHAUSTED|UNAVAILABLE|DEADLINE_EXCEEDED|timeout|timed out|high demand/i.test(msg)) {
    return true;
  }
  return false;
}

const MAX_RATE_LIMIT_RETRIES = Number(process.env.AI_MAX_RETRIES) || 2;

/**
 * Public entry point. runSyllabusSuggestion owns the role's rate/TPM limiting
 * (via the queue) and the orchestrator provider fallback chain, so an exhausted
 * primary still resolves through the configured backup provider before
 * surfacing. The returned promise resolves with the same result shape, so the
 * HTTP contract is unchanged.
 *
 * This loop adds a light outer retry for provider 429s that slip past the inner
 * handling; it re-raises immediately on a non-retryable error.
 */
async function generateSyllabusSuggestion(params) {
  const cacheKey = finalSuggestionKey(params);
  const cached = getCachedFinalSuggestion(cacheKey);
  if (cached) {
    return cached;
  }

  let lastErr;
  for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt++) {
    try {
      const result = await runSyllabusSuggestion(params);
      setCachedFinalSuggestion(cacheKey, result);
      return result;
    } catch (err) {
      lastErr = err;
      // Non-retryable (e.g. daily budget exhausted) or retries spent -> surface.
      if (err?.retryable === false || !isRateLimitError(err) || attempt === MAX_RATE_LIMIT_RETRIES) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
  throw lastErr;
}

module.exports = {
  generateSyllabusSuggestion,
};
