"use strict";

// Orchestrate syllabus AI generation.
const {
  getSystemPrompt,
  getSyllabusPrompt,
  getRevisionPrompt,
} = require("./llm/prompts");
const {
  withRetry,
  isProviderBusyError,
  isTransientProviderError,
  sleep,
} = require("./llm/retry");
const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const { getVercelModel } = require("../../shared/lib/llm-client");
const aiQueue = require("./queue");
const { generateOnce } = require("./llm/llm-call");
const { generateFullChunked } = require("./generation/generate-chunked");
const { buildGenerationPlan } = require("./generation/generation-plan");
const { enforceEditRunStructure } = require("./generation/enforce-edit-structure");
const { postProcessSectionReferences } = require("./generation/section-reference-postprocess");
const { runGenerationGuards } = require("./guard/generation-guards");
// context loading moved to generation/generation-context-gate.js
const { loadGenerationContext } = require("./generation/generation-context-gate");
const {
  finalSuggestionKey,
  getCachedFinalSuggestion,
  setCachedFinalSuggestion,
} = require("./generation/suggestion-cache");
const {
  createLookupBookTool,
} = require("./references");
const { scrubInstructionBleed } = require("./guard/instruction-scrub");
const {
  activeLoopsFor,
  findPartialRowDefects,
  buildQualityFeedback,
} = require("./generation/output-quality");

// Collect outline topic texts from existing contents.
// These topics feed the tier-2b subject check, the subject-gate topic lines,
// and the references verification and repair pipeline.
// Topics anchor to the course subject first.
// A stale or edited off-course topic in a saved outline must not become
// citation authority (measured escape: 3 nursing books restored into an IT syllabus
// via one unanchored saved topic).
async function collectAnchoredOutlineTopicTexts(contents, course, description) {
  const { collectPlanTopics } = require("./generation/chunk-planner");
  const { anchoredTopicTexts } = require("./references");
  try {
    const texts = (collectPlanTopics(contents) ?? [])
      .filter((t) => typeof t?.text === "string" && t.text.trim())
      .map((t) => t.text);
    return await anchoredTopicTexts(texts, {
      title: course?.title ?? null,
      code: course?.courseCode ?? null,
      description: description ?? null,
    });
  } catch (_) {
    return [];
  }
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

// Revision base contents: caller-provided, else the source syllabus row.
// Fetch failures fall back to normal generation (best effort).
async function loadRevisionBaseContents(oldSyllabusContents, revisionSourceId) {
  if (oldSyllabusContents || !revisionSourceId) return oldSyllabusContents;
  try {
    const source = await prisma.syllabus.findUnique({
      where: { id: revisionSourceId },
      select: { contents: true, archived: true },
    });
    if (source?.contents) return source.contents;
  } catch (_) {
    // ignore fetch errors, fallback to normal generation
  }
  return null;
}

// Build the user prompt: revision prompt when a revision base exists, else
// the fresh-draft prompt. Both branches share every other argument.
function buildSyllabusPrompt(args) {
  const {
    shouldUseRevision,
    curriculumContext,
    course,
    effectiveCourseDescription,
    revisionBaseContents,
    currentContents,
    instruction,
    guardConflict,
    contextSections,
    mode,
    targetSection,
    includeKeys,
    structure,
    semesterContext,
    effectiveSelectedPO,
    formulaHostKey,
    resolvedLockedFields,
  } = args;
  const promptArgs = {
    curriculumContext,
    courseTitle: course.title,
    courseDescription: effectiveCourseDescription,
    courseCode: course?.courseCode ?? curriculumContext.courseCode,
    currentContents,
    instruction,
    guardConflict,
    contextSections,
    targetSection: mode === "section" ? targetSection : undefined,
    includeKeys: mode === "segment" ? includeKeys : undefined,
    structure,
    semesterContext,
    selectedPO: effectiveSelectedPO,
    formulaHostKey,
    lockedFields: resolvedLockedFields,
  };
  return shouldUseRevision
    ? getRevisionPrompt({ ...promptArgs, oldSyllabusContents: revisionBaseContents || currentContents })
    : getSyllabusPrompt(promptArgs);
}

// Single-call generation with the structural quality retry. Only structural
// empty-row defects retry; all style/artifact/rubric/outline checks are
// prompt fences (parity with the chunked path).
async function generateSingleCallWithQualityRetry({
  llmModel,
  systemPrompt,
  syllabusPrompt,
  zodSchema,
  structure,
  schemaOptions,
  tools,
  toolTexts,
  loops,
}) {
  let result = await aiQueue.enqueue({
    fn: () =>
      withRetry(() =>
        generateOnce({
          llmModel,
          systemPrompt,
          syllabusPrompt,
          zodSchema,
          structure,
          schemaOptions,
          tools,
          toolCollector: toolTexts,
        }),
      ),
  });

  const partialDefects = findPartialRowDefects(result, loops);
  if (partialDefects.length > 0) {
    const retryPrompt = syllabusPrompt + buildQualityFeedback({ partialDefects });
    try {
      const retried = await aiQueue.enqueue({
        fn: () =>
          withRetry(() =>
            generateOnce({
              llmModel,
              systemPrompt,
              syllabusPrompt: retryPrompt,
              zodSchema,
              structure,
              schemaOptions,
              tools,
              toolCollector: toolTexts,
            }),
          ),
      });
      const problemKeys = new Set(partialDefects.map((d) => d.key));
      for (const key of problemKeys) {
        if (retried[key] === undefined) continue;
        const improved =
          findPartialRowDefects({ [key]: retried[key] }, loops).length <=
          findPartialRowDefects({ [key]: result[key] }, loops).length;
        if (improved) result[key] = retried[key];
      }
      result = retried;
    } catch (retryErr) {
      console.warn("[ai.service] quality-retry failed; keeping first output:", retryErr?.message);
    }
    const leftover = findPartialRowDefects(result, loops);
    if (leftover.length > 0) console.warn("[ai.service] partial rows left as-is:", JSON.stringify(leftover));
  }
  return result;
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
  contextSections,
  isRevision = false,
  oldSyllabusContents = null,
  revisionSourceId = null,
  withBookLookup = false,
  onProgress = null,
  onEvent = null,
  onPartial = null,
}) {
  const currentYear = new Date().getFullYear();
  const gate = await loadGenerationContext({
    syllabusId,
    mode,
    targetSection,
    courseId,
    courseDescription,
    yearLevel,
    selectedPO,
  });
  const { course, effectiveCourseDescription, effectiveSelectedPO, structure } = gate;
  const context = gate.context;

  // Hard gate: reject instructions that target a different subject before
  // generation (deterministic tiers + LLM relevance judge), plus the advisory
  // course-description conflict flag. Full sequence in guard/generation-guards.
  const guardFlag = await runGenerationGuards({
    course,
    effectiveCourseDescription,
    instruction,
    gateTopicLines: await collectAnchoredOutlineTopicTexts(
      currentContents ?? oldSyllabusContents ?? contextSections ?? null,
      course,
      effectiveCourseDescription,
    ),
    onEvent,
  });

  if (mode === "segment" && (!Array.isArray(includeKeys) || includeKeys.length === 0)) {
    throw new AppError("At least one section is required for selected-section generation.", 400);
  }

  const plan = await buildGenerationPlan({
    context,
    course,
    structure,
    effectiveSelectedPO,
    mode,
    targetSection,
    includeKeys,
    currentContents,
    oldSyllabusContents,
    withBookLookup,
  });
  const {
    resolvedLockedFields,
    schemaOptions,
    formulaHostKey,
    zodSchema,
    jsonShapeGuide,
    selectedSectionHint,
    semesterContext,
    curriculumContext,
    includesReferences,
  } = plan;

  const systemPrompt = getSystemPrompt({
    curriculumContext,
    currentYear,
    selectedPO: effectiveSelectedPO,
    structure,
    lockedFields: resolvedLockedFields,
    includeKeys,
    jsonShapeGuide:
      mode === "section"
        ? `${jsonShapeGuide}\n\nSECTION MODE: emit only the properties for the focused section (schema is restricted).`
        : `${jsonShapeGuide}${selectedSectionHint}`,
    useToolLookup: includesReferences,
  });

  const revisionBaseContents = await loadRevisionBaseContents(oldSyllabusContents, revisionSourceId);
  const shouldUseRevision = isRevision || !!revisionBaseContents || !!revisionSourceId;

  const syllabusPrompt = buildSyllabusPrompt({
    shouldUseRevision,
    curriculumContext,
    course,
    effectiveCourseDescription,
    revisionBaseContents,
    currentContents,
    instruction,
    guardConflict: !!guardFlag?.offCourse,
    contextSections,
    mode,
    targetSection,
    includeKeys,
    structure,
    semesterContext,
    effectiveSelectedPO,
    formulaHostKey,
    resolvedLockedFields,
  });

  const llmModel = getVercelModel();

  // Register the book-lookup tool when any AI-enabled template entry (loop
  // or variable) looks reference-like, or the client explicitly requested it.
  const tools = {};
  let lookupSubjectForChunked = null;
  // Hard per-chunk search budget (reset before each chunked/section call).
  // Returned as a normal result, never thrown: the model reads it as a state
  // signal ("stop, finalize"), not a tool failure to retry.
  const lookupBudget = { count: 0 };
  if (includesReferences) {
    const lookupSubject = {
      title: course?.title ?? null,
      code: course?.courseCode ?? null,
      description: effectiveCourseDescription ?? null,
      // Section and segment runs carry an existing outline in
      // currentContents or oldSyllabusContents: the same anchored gate lines
      // the chunked references pass builds from the generated plan. Without
      // them the gate checks description only, which wrongly rejects focused
      // on-course queries (rumble-measured: 0.33 vs description, 0.90 vs
      // topic).
      topicLines: await collectAnchoredOutlineTopicTexts(
        currentContents ?? oldSyllabusContents ?? contextSections ?? null,
        course,
        effectiveCourseDescription,
      ),
    };
    tools.lookupBook = createLookupBookTool(lookupBudget, lookupSubject);
    // Carried separately (never inside `tools` — streamText must only see
    // real tool objects) so the chunked references pass can rebuild the
    // tool with the generated weekly topics as extra gate lines.
    lookupSubjectForChunked = lookupSubject;
  }

  // Full drafts over a multi-section template: generate chunk by chunk with
  // the tier DAG instead of one giant call.
  const enabledCount =
    (structure?.variables?.length || 0) + (structure?.loops?.length || 0);
  if (mode === "full" && enabledCount > 3) {
    const basePromptArgs = {
      curriculumContext,
      courseTitle: course?.title || effectiveCourseDescription?.slice(0, 100) || "Course",
      courseDescription: effectiveCourseDescription,
      courseCode: course?.courseCode ?? curriculumContext.courseCode,
      currentContents,
      instruction,
      oldSyllabusContents: revisionBaseContents || currentContents,
      isRevision: !!revisionBaseContents,
      semesterContext,
      selectedPO: effectiveSelectedPO,
      guardConflict: !!guardFlag?.offCourse,
    };
    const chunkedModel = getVercelModel({});
    const chunkedResult = await generateFullChunked({
      llmModel: chunkedModel,
      basePromptArgs,
      structure,
      schemaOptions,
      tools,
      lookupBudget,
      lookupSubject: lookupSubjectForChunked,
      contextSections,
      lockedFields: resolvedLockedFields,
      onProgress,
      onEvent,
      onPartial,
    });
    // The generateSyllabusSuggestion wrapper owns caching with one key. The
    // inner key once desynced from it when academicYear or semester was
    // null, storing results twice (QA finding).
    return { mode, targetSection: undefined, suggestion: chunkedResult };
  }

  // Single-call path (section / segment / small templates).
  const toolTexts = [];
  lookupBudget.count = 0;
  try {
    onProgress?.({ steps: ["section"], done: [], current: "section", total: 1 });
  } catch (_) {}
  const loops = activeLoopsFor(structure, schemaOptions);
  let result = await generateSingleCallWithQualityRetry({
    llmModel,
    systemPrompt,
    syllabusPrompt,
    zodSchema,
    structure,
    schemaOptions,
    tools,
    toolTexts,
    loops,
  });
  await postProcessSectionReferences({
    result,
    structure,
    toolTexts,
    llmCallArgs: { llmModel, systemPrompt, syllabusPrompt, zodSchema, structure, schemaOptions, tools },
    collectAnchoredOutlineTopicTexts,
    course,
    effectiveCourseDescription,
    currentContents,
    oldSyllabusContents,
    contextSections,
    loops,
    onEvent,
  });

  // Instruction-bleed removal for parity with the chunked path: strip
  // distinctive instruction words absent from course text, sub-bullet by
  // sub-bullet.
  const courseTextLower = [course?.title, course?.courseCode, effectiveCourseDescription]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  scrubInstructionBleed(result, instruction, courseTextLower, "ai.service (section path)");

  // Refine is an in-place edit: the model may consolidate rows or recompute
  // weights despite the prompt guard. Restore the source row count and pin
  // numeric fields (same edit-run condition as the REWRITE TASK).
  if (instruction?.trim() && Array.isArray(includeKeys) && includeKeys.length > 0) {
    enforceEditRunStructure(result, currentContents, includeKeys);
  }

  try {
    onProgress?.({ steps: ["section"], done: ["section"], current: null, total: 1 });
  } catch (_) {}

  return {
    mode,
    targetSection: mode === "section" ? schemaOptions.targetSection : undefined,
    suggestion: mode === "section" ? pickSection(result, schemaOptions.targetSection) : result,
  };
}

const MAX_RATE_LIMIT_RETRIES = Number(process.env.AI_MAX_RETRIES) || 2;

// Identify results degraded by an outage.
// Reference backstops set this flag when they clear references during catalog outages.
// The wrapper caches these results under a short TTL instead of the 6-hour standard TTL.
// The wrapper removes the flag before returning so clients never see it.
function referenceSectionsClearedByOutage(result) {
  return Boolean(result?.__referencesClearedByOutage);
}

// Resolve the cache identity: settings, course title, template and curriculum
// IDs. Each affects generated output and must be part of the cache key.
// Lookups are best effort: a failed lookup degrades to a narrower key, never
// an error (QA findings on stale cross-boundary caches).
async function resolveCacheKeyInputs(params) {
  let settings = null;
  try {
    settings = await require("../settings").getSettings();
  } catch (_) {}
  let courseTitle = null;
  try {
    if (params?.courseId) {
      const cachedCourse = await prisma.courses.findUnique({
        where: { id: params.courseId },
        select: { title: true },
      });
      courseTitle = cachedCourse?.title ?? null;
    } else if (params?.syllabusId) {
      const cachedSyllabus = await prisma.syllabus.findUnique({
        where: { id: params.syllabusId },
        select: { courses: { select: { title: true } } },
      });
      courseTitle = cachedSyllabus?.courses?.title ?? null;
    }
  } catch (_) {}
  // Preserve caller-provided title when no ID resolved one.
  courseTitle = courseTitle ?? params?.courseTitle ?? null;
  let templateId = params?.templateId ?? null;
  let curriculumId = params?.curriculumId ?? null;
  try {
    if (!templateId || !curriculumId) {
      const syllabusKey = params?.syllabusId;
      if (syllabusKey) {
        const cachedSyllabusIds = await prisma.syllabus.findUnique({
          where: { id: syllabusKey },
          select: { templateId: true, curriculumId: true },
        });
        templateId = templateId ?? cachedSyllabusIds?.templateId ?? null;
        curriculumId = curriculumId ?? cachedSyllabusIds?.curriculumId ?? null;
      }
    }
  } catch (_) {}
  return { settings, courseTitle, templateId, curriculumId };
}

async function generateSyllabusSuggestion(params) {
  const { settings, courseTitle, templateId, curriculumId } = await resolveCacheKeyInputs(params);
  const cacheKey = finalSuggestionKey({
    ...params,
    courseTitle,
    templateId,
    curriculumId,
    settings,
  });
  const cached = getCachedFinalSuggestion(cacheKey);
  if (cached) return cached;

  let lastErr;
  let busyRunRetries = 0; // provider rate-limit gets exactly ONE whole-run retry after a cool-down
  for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt++) {
    try {
      const result = await runSyllabusSuggestion(params);
      // result is validated object (parseAndValidate → JSON.parse + Zod), never a
      // pre-stringified JSON string with literal \n — stored as object so
      // res.json's JSON.stringify escapes control chars correctly.
      // Cache degraded results under a short TTL only.
      // If references were cleared by a catalog outage, do not serve empty references for 6 hours.
      // QA finding: outage output was cached at standard TTL, and users received empty references post-recovery.
      const degraded = referenceSectionsClearedByOutage(result);
      setCachedFinalSuggestion(cacheKey, result, degraded ? 60_000 : undefined);
      if (degraded) delete result.__referencesClearedByOutage;
      return result;
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message ?? "").toLowerCase();
      const isBusy =
        isProviderBusyError(err) || /rate.?limit|quota|too many requests|provider busy|请求数限制|频率限制|达到总请求/i.test(msg);
      if (isBusy) {
        if (busyRunRetries >= 1) throw err;
        busyRunRetries += 1;
        await sleep(15000);
        continue;
      }
      const isTransient = isTransientProviderError(err);
      if (!isTransient || attempt === MAX_RATE_LIMIT_RETRIES) throw err;
      await sleep(1000 * 2 ** attempt);
    }
  }
  throw lastErr;
}

module.exports = {
  generateSyllabusSuggestion,
};
