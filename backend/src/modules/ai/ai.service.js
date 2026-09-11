"use strict";

// Orchestrate syllabus AI generation.
const {
  getSystemPrompt,
  getSyllabusPrompt,
  getRevisionPrompt,
  pickFormulaHostKey,
  hasFormulaSignalKeys,
} = require("./utils/prompts");
const {
  withRetry,
  isProviderBusyError,
  isTransientProviderError,
  sleep,
} = require("./utils/retry");
const {
  buildGeminiResponseSchema,
  buildJsonShapeGuide,
  buildZodSchema,
  assertSchemaNotEmpty,
  isAiEnabledVariable,
  isAiEnabledLoop,
  isAlignmentStructuralLoop,
  isOutcomeBearingLoop,
  poAnchorText,
  isAnchorBasedLoop: isStructuralAnchorBasedLoop,
  findAnchorField: findStructuralAnchorField,
  TERM_WEEKS,
} = require("../templates");
const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const { getVercelModel } = require("../../shared/lib/llm-client");
const aiQueue = require("./queue");
const { generateOnce } = require("./utils/llm-call");
const { classifyInstruction } = require("./utils/instruction-guard");
const { classifyPromptRelevance } = require("./utils/prompt-relevance");
const { generateFullChunked } = require("./utils/generate-chunked");
const { getCourseContext, getSyllabusContext } = require("./utils/generation-context");
const {
  finalSuggestionKey,
  getCachedFinalSuggestion,
  setCachedFinalSuggestion,
} = require("./utils/suggestion-cache");
const {
  createLookupBookTool,
  isReferenceLikeEntry,
  parseCatalogEntries,
  verifyReferencesCoverage,
  repairReferencesFromCatalog,
  isFreeOfInstructionBleed,
} = require("./references");
const {
  activeLoopsFor,
  findPartialRowDefects,
  stripAllEmptyRows,
  buildQualityFeedback,
} = require("./utils/output-quality");

function isEmptyRow(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return true;
  return Object.values(row).every((v) => v == null || (typeof v === "string" && v.trim() === ""));
}

function resolveAnchoredPoCount(structure, contents, selectedPOs) {
  if (selectedPOs.length > 0) return selectedPOs.length;
  const poText = typeof contents?.program_outcomes === "string" ? contents.program_outcomes : "";
  const lines = poText.split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length > 0) return lines.length;
  for (const loop of structure?.loops ?? []) {
    if (!isStructuralAnchorBasedLoop(loop)) continue;
    const anchorField = findStructuralAnchorField(loop);
    if (!anchorField) continue;
    const rows = Array.isArray(contents?.[loop.name]) ? contents[loop.name] : [];
    const filled = rows.filter((row) => typeof row?.[anchorField.name] === "string" && row[anchorField.name].trim()).length;
    if (filled > 0) return filled;
  }
  return 0;
}

// Pin loop row counts to the instructor PO selection.
// Anchors resolved from syllabus contents take precedence over static template snapshots.
function deriveCreationAnchors(structure, lockedFields, contents, selectedProgramOutcomes = []) {
  const resolvedLockedFields = { ...(lockedFields ?? {}) };
  const expectedLoopRowCounts = {};
  const selectedPOs = Array.isArray(selectedProgramOutcomes) ? selectedProgramOutcomes.filter(Boolean) : [];
  const anchoredPOCount = resolveAnchoredPoCount(structure, contents, selectedPOs);
  let pinnedAny = false;
  for (const loop of structure?.loops ?? []) {
    // Structural detection: alignment loops pin to PO count via
    // outcome+indicator/assessment fields, not name regex.
    if (isAlignmentStructuralLoop(loop) || isOutcomeBearingLoop(loop)) {
      if (anchoredPOCount > 0) {
        expectedLoopRowCounts[loop.name] = anchoredPOCount;
        pinnedAny = true;
      }
      continue;
    }
    if (!isStructuralAnchorBasedLoop(loop)) {
      const rows = Array.isArray(contents?.[loop.name]) ? contents[loop.name] : [];
      // Non-anchor loops (e.g., learning_plan) should be driven by template
      // rowSpan, not current row count. Only pin when there are multiple
      // rows of actual user content.
      if (rows.length <= 1) continue;
      const nonEmptyRows = rows.filter((r) => !isEmptyRow(r));
      if (nonEmptyRows.length <= 1) continue;
      expectedLoopRowCounts[loop.name] = rows.length;
      pinnedAny = true;
      continue;
    }
    const anchorField = findStructuralAnchorField(loop) || (loop.fields ?? []).find((f) => f?.name);
    if (!anchorField) continue;
    if (anchoredPOCount > 0) {
      resolvedLockedFields[loop.name] = selectedPOs.map((po, index) => ({ [anchorField.name]: poAnchorText(po, index) }));
      expectedLoopRowCounts[loop.name] = anchoredPOCount;
      pinnedAny = true;
      continue;
    }
    const rows = Array.isArray(contents?.[loop.name]) ? contents[loop.name] : [];
    if (rows.length === 0) continue;
    if (rows.length === 1 && isEmptyRow(rows[0])) continue;
    const usableRows = rows.filter((r) => typeof r?.[anchorField.name] === "string" && r[anchorField.name].trim());
    if (usableRows.length > 0) {
      expectedLoopRowCounts[loop.name] = usableRows.length;
      pinnedAny = true;
    } else {
      const hasAnyContent = rows.some((r) => !isEmptyRow(r));
      if (!hasAnyContent) continue;
      expectedLoopRowCounts[loop.name] = rows.length;
      pinnedAny = true;
    }
  }
  return pinnedAny ? { resolvedLockedFields, expectedLoopRowCounts } : null;
}

// Collect outline topic texts from existing contents.
// These topics feed the tier-2b subject check, the subject-gate topic lines,
// and the references verification and repair pipeline.
// Topics anchor to the course subject first.
// A stale or edited off-course topic in a saved outline must not become
// citation authority (measured escape: 3 nursing books restored into an IT syllabus
// via one unanchored saved topic).
async function collectAnchoredOutlineTopicTexts(contents, course, description) {
  const { collectPlanTopics } = require("./utils/chunk-planner");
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
    throw new AppError("Course not found.", 404);
  }

  if (!effectiveCourseDescription?.trim()) {
    throw new AppError("Course description is required for AI generation.", 400);
  }

  if (!Array.isArray(effectiveSelectedPO) || effectiveSelectedPO.length === 0) {
    throw new AppError("Select at least one Program Outcome first.", 400);
  }

  const structure = template?.structure;
  if (!structure || typeof structure !== "object") {
    throw new AppError("Syllabus template structure is required for AI generation.", 400);
  }

  if (mode === "section" && !targetSection?.trim()) {
    throw new AppError("Section target is required for section generation.", 400);
  }

  // Hard gate: reject instructions that target a different subject before any
  // generation work. The job fails fast with the classifier's message (no
  // tokens spent) and the UI shows a guard_rejected alert so the user can
  // realign the prompt with the course. This used to be advisory — flag,
  // proceed, silently ignore the user's instruction — which gave no reliable
  // signal that the prompt was discarded. A hard block trades UI friction on
  // classifier false positives for clarity; measured false-positive cases
  // live in scripts/tmp-qa-spike-false-positives.js. Classification
  // infrastructure errors (e.g. embedding outage) degrade to advisory:
  // generation proceeds and the runtime defenses still hold the line.
  let classification = null;
  try {
    classification = await classifyInstruction(instruction, {
      title: course?.title,
      code: course?.courseCode,
      description: effectiveCourseDescription,
      // No draft outline exists before generation starts.
      // Topic lines come from existing outline rows in current contents
      // or the revision base.
      // When these rows do not exist (first-run full generation),
      // tier 2b finds no lines to check and remains inactive.
      topicLines: await collectAnchoredOutlineTopicTexts(
        currentContents ?? oldSyllabusContents ?? contextSections ?? null,
        course,
        effectiveCourseDescription,
      ),
    });
  } catch (guardError) {
    console.warn("[ai/instruction-guard] classification failed:", guardError?.message);
  }
  if (classification?.offCourse) {
    try {
      onEvent?.("guard_rejected", classification.message);
    } catch (_) {}
    console.warn(`[ai/instruction-guard] rejected (tier ${classification.tier}) off-course instruction: "${String(instruction).slice(0, 120)}"`);
    throw new AppError(classification.message, 400);
  }

  // LLM pre-classification closes the remaining gap: short (<12 words)
  // off-course prompts with no lexicon term (measured example: "create the
  // references for cybersecurity" on Intro to Computing) cannot be separated
  // from valid vague enhancement prompts by embedding similarity — the score
  // bands overlap. A one-shot judge call blocks them before any generation
  // work. Fail-open: relay errors or timeouts never block faculty.
  if (String(instruction ?? "").trim()) {
    const relevance = await classifyPromptRelevance({
      instruction,
      course: {
        title: course?.title,
        code: course?.courseCode,
        description: effectiveCourseDescription,
      },
    });
    if (relevance.evaluated && relevance.verdict !== "relevant") {
      // Fixed template per verdict. The judge's reason stays in the server
      // log only.
      const message = relevance.verdict === "not_valid"
        ? "This instruction is not readable text. Enter a clear instruction about the course subject. Then generate again."
        : `This instruction is about a different subject than "${course?.title ?? "the selected course"}". Align the instruction with the course subject. Then generate again.`;
      try {
        onEvent?.("guard_rejected", message);
      } catch (_) {}
      console.warn(`[ai/prompt-relevance] rejected (verdict ${relevance.verdict}) instruction: "${String(instruction).slice(0, 120)}" (judge reason: ${relevance.reason})`);
      throw new AppError(message, 400);
    }
  }

  // Instructors can edit the course description. Unchecked descriptions
  // allowed injected prompt text to bypass all tiers (QA finding).
  // Descriptions are stored course data rather than a per-run prompt, so a
  // conflict stays advisory: flag it in the job history and let the
  // CONFLICT NOTICE prompt neutralize it while the user corrects it.
  let guardFlag = null;
  try {
    const descriptionClassification = await classifyInstruction(effectiveCourseDescription, {
      title: course?.title,
      code: course?.courseCode,
      description: effectiveCourseDescription,
      topicLines: [],
    });
    if (descriptionClassification.offCourse) {
      guardFlag = descriptionClassification;
      try {
        onEvent?.("guard_flagged", `The course description contains instructions that conflict with the course subject. ${descriptionClassification.message}`);
      } catch (_) {}
      console.warn(`[ai/instruction-guard] flagged (tier ${descriptionClassification.tier}) off-course text in course description`);
    }
  } catch (descriptionGuardError) {
    console.warn("[ai/instruction-guard] description classification failed:", descriptionGuardError?.message);
  }

  if (mode === "segment" && (!Array.isArray(includeKeys) || includeKeys.length === 0)) {
    throw new AppError("At least one section is required for selected-section generation.", 400);
  }

  const lockedFieldsForRun = template?.lockedFields ?? {};
  const creationAnchors = deriveCreationAnchors(
    structure,
    lockedFieldsForRun,
    context.contents ?? currentContents ?? oldSyllabusContents ?? null,
    effectiveSelectedPO,
  );
  const resolvedLockedFields =
    creationAnchors?.resolvedLockedFields ?? lockedFieldsForRun;
  const schemaOptions = {
    mode,
    targetSection: mode === "section" ? targetSection.trim() : undefined,
    includeKeys,
    lockedFields: resolvedLockedFields,
    ...(creationAnchors
      ? { expectedLoopRowCounts: creationAnchors.expectedLoopRowCounts }
      : {}),
  };

  // FIX formula-host: pick the one unlocked section (in scope for this call)
  // that will carry the final-grade formula sentence.
  const formulaScopeKeys =
    mode === "section"
      ? [schemaOptions.targetSection]
      : mode === "segment"
        ? includeKeys
        : Array.isArray(structure.sectionOrder) && structure.sectionOrder.length > 0
          ? structure.sectionOrder
          : null;
  const formulaHostKey = pickFormulaHostKey({
    structure,
    includeKeys: formulaScopeKeys,
    lockedFields: lockedFieldsForRun,
  });
  if (!formulaHostKey && hasFormulaSignalKeys(structure)) {
    console.warn("[ai.service] grade formula: no unlocked host key in scope — skipping formula placement");
  }

  const responseSchema = buildGeminiResponseSchema(structure, schemaOptions);
  try {
    assertSchemaNotEmpty(responseSchema, mode, schemaOptions.targetSection);
  } catch (error) {
    throw new AppError(error.message ?? "Invalid AI template schema.", 400);
  }

  const zodSchema = buildZodSchema(structure, schemaOptions);
  // Full schemaOptions (lockedFields + expectedLoopRowCounts) so the shape
  // guide matches the enforced zod schema: locked loops excluded, pinned
  // loops shown with their exact row count.
  const jsonShapeGuide = buildJsonShapeGuide(structure, schemaOptions);
  const selectedSectionHint =
    mode === "segment" && Array.isArray(includeKeys) && includeKeys.length > 0
      ? `\n\nSELECTED SECTIONS MODE: emit only these template sections (schema is restricted to them):\n${includeKeys.join("\n")}`
      : "";

  const programs = context.programs ?? [];
  const onsitePct = Number(process.env.SYLLABUS_ONSITE_PCT) || 70;
  const offsitePct = 100 - onsitePct;

  // Dean-configurable academic settings (semester + term length drive week
  // ranges, care weeks, and the semester/AY header field)
  let systemSettings = null;
  try {
    systemSettings = await require("../settings").getSettings();
  } catch (_) {}
  const termWeeks = Number(systemSettings && systemSettings.termWeeks) || TERM_WEEKS;
  const semesterLabel = (systemSettings && systemSettings.semester) || "1st Semester";
  const academicYearLabel = (systemSettings && systemSettings.academicYear) || "";
  let semesterContext = semesterLabel;
  if (academicYearLabel) semesterContext = semesterContext + ", AY " + academicYearLabel;

  const mock_curriculum = {
    weeks: termWeeks,
    semester: semesterContext,
    programs: programs.map((program) => ({
      name: program.name,
    })),
    yearLevel: context.yearLevel,
    onsitePct,
    offsitePct,
    courseCode: course?.courseCode ?? null,
  };

  // Register the book-lookup tool when any AI-enabled template entry (loop
  // or variable) looks reference-like, or the client explicitly requested it.
  const includesReferences =
    withBookLookup === true ||
    (structure.loops ?? []).some((l) => isAiEnabledLoop(l) && isReferenceLikeEntry(l)) ||
    (structure.variables ?? []).some((v) => isAiEnabledVariable(v) && isReferenceLikeEntry(v));

  const tools = {};
  let lookupSubjectForChunked = null;
  // Hard per-chunk search budget (reset before each chunked/section call).
  // Returned as a normal result — never thrown — so the model reads it as a
  // state signal ("stop, finalize") instead of a tool failure to retry.
  const lookupBudget = { count: 0 };
  if (includesReferences) {
    const lookupSubject = {
      title: course?.title ?? null,
      code: course?.courseCode ?? null,
      description: effectiveCourseDescription ?? null,
      // Section and segment runs usually contain an existing outline in
      // currentContents or oldSyllabusContents.
      // These supply the same anchored gate lines that the chunked references pass
      // builds from the generated plan.
      // Without these lines, the gate checks the description only.
      // A description-only gate rejects focused on-course queries incorrectly
      // (rumble-measured: 0.33 against description, 0.90 against its topic).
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

  const systemPrompt = getSystemPrompt({
    mock_curriculum,
    currentYear,
    selectedPO: effectiveSelectedPO,
    structure,
    lockedFields: resolvedLockedFields,
    courseTitle: course?.title,
    courseCode: course?.courseCode ?? mock_curriculum.courseCode,
    courseDescription: effectiveCourseDescription,
    jsonShapeGuide:
      mode === "section"
        ? `${jsonShapeGuide}\n\nSECTION MODE: emit only the properties for the focused section (schema is restricted).`
        : `${jsonShapeGuide}${selectedSectionHint}`,
    useToolLookup: includesReferences,
  });

  let revisionBaseContents = oldSyllabusContents;
  if (!revisionBaseContents && revisionSourceId) {
    try {
      const source = await prisma.syllabus.findUnique({
        where: { id: revisionSourceId },
        select: { contents: true, archived: true },
      });
      if (source?.contents) revisionBaseContents = source.contents;
    } catch (_) {
      // ignore fetch errors, fallback to normal generation
    }
  }
  const shouldUseRevision = isRevision || !!revisionBaseContents || !!revisionSourceId;

  const syllabusPrompt = shouldUseRevision
    ? getRevisionPrompt({
        mock_curriculum,
        courseTitle: course.title,
        courseDescription: effectiveCourseDescription,
        courseCode: course?.courseCode ?? mock_curriculum.courseCode,
        oldSyllabusContents: revisionBaseContents || currentContents,
        currentContents,
        instruction,
        guardConflict: !!guardFlag?.offCourse,
        contextSections,
        targetSection: mode === "section" ? targetSection : undefined,
        includeKeys: mode === "segment" ? includeKeys : undefined,
        structure,
        semesterContext,
        selectedPO: effectiveSelectedPO,
        formulaHostKey,
        lockedFields: resolvedLockedFields,
      })
    : getSyllabusPrompt({
        mock_curriculum,
        courseTitle: course.title,
        courseDescription: effectiveCourseDescription,
        courseCode: course?.courseCode ?? mock_curriculum.courseCode,
        currentContents,
        instruction,
        guardConflict: !!guardFlag?.offCourse,
        contextSections,
        targetSection: mode === "section" ? targetSection : undefined,
        includeKeys: mode === "segment" ? includeKeys : undefined,
        structure,
        semesterContext,
        selectedPO: effectiveSelectedPO,
        formulaHostKey,
        lockedFields: resolvedLockedFields,
      });

  const llmModel = getVercelModel();

  // Full drafts over a multi-section template: generate chunk by chunk with
  // the tier DAG instead of one giant call.
  const enabledCount =
    (structure?.variables?.length || 0) + (structure?.loops?.length || 0);
  if (mode === "full" && enabledCount > 3) {
    const basePromptArgs = {
      mock_curriculum,
      courseTitle: course?.title || effectiveCourseDescription?.slice(0, 100) || "Course",
      courseDescription: effectiveCourseDescription,
      courseCode: course?.courseCode ?? mock_curriculum.courseCode,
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
    // The generateSyllabusSuggestion wrapper controls caching with one key
    // and one store. The inner key previously desynchronized from the wrapper
    // when academicYear or semester was null (defaults ""/"1st Semester" versus null).
    // This previously stored the result twice (QA findings: double cache and desync).
    return { mode, targetSection: undefined, suggestion: chunkedResult };
  }

  // Single-call path (section / segment / small templates).
  const toolTexts = [];
  lookupBudget.count = 0;
  try {
    onProgress?.({ steps: ["section"], done: [], current: "section", total: 1 });
  } catch (_) {}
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

  // Only structural empty-row defects retry; all style/artifact/rubric/outline
  // checks are prompt fences.
  const loops = activeLoopsFor(structure, schemaOptions);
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
  // Verify and repair references for parity with the chunked path.
  // QA invariant #28: every generation entry point provides the same grounding guarantees.
  // This step runs only when this call generated a reference section.
  // It applies the same sequence as the chunked references pass:
  // verify coverage with retry feedback, then perform deterministic catalog repair.
  const referenceKeys = [...(structure.variables ?? []), ...(structure.loops ?? [])]
    .filter((entry) => isReferenceLikeEntry(entry) && result[entry?.name] !== undefined)
    .map((entry) => entry.name);
  const entryByName = new Map(
    [...(structure.variables ?? []), ...(structure.loops ?? [])].map((entry) => [entry?.name, entry]),
  );
  if (referenceKeys.length > 0 && parseCatalogEntries(toolTexts).length > 0) {
    const outlineTopics = await collectAnchoredOutlineTopicTexts(currentContents ?? oldSyllabusContents ?? contextSections ?? null, course, effectiveCourseDescription);
    const repairSubject = { title: course?.title ?? null, code: course?.courseCode ?? null, description: effectiveCourseDescription ?? null };
    const verifyChunk = { keys: referenceKeys, name: "references" };
    try {
      const refFeedback = await verifyReferencesCoverage(verifyChunk, result, {
        seedTopics: outlineTopics,
        toolTexts,
      });
      if (refFeedback) {
        console.warn(`[ai.service] references grounding gaps (section path): ${refFeedback.slice(0, 240)}`);
        try {
          const retried = await aiQueue.enqueue({
            fn: () =>
              withRetry(() =>
                generateOnce({
                  llmModel,
                  systemPrompt,
                  syllabusPrompt: syllabusPrompt + `\n\n${refFeedback}`,
                  zodSchema,
                  structure,
                  schemaOptions,
                  tools,
                  toolCollector: toolTexts,
                }),
              ),
          });
          for (const key of referenceKeys) {
            if (retried[key] !== undefined) result[key] = retried[key];
          }
        } catch (retryErr) {
          console.warn("[ai.service] references retry failed; keeping initial output:", retryErr?.message);
        }
        let uncoveredTopics = [];
        const postCheck = await verifyReferencesCoverage(verifyChunk, result, {
          seedTopics: outlineTopics,
          toolTexts,
          final: true,
          onUncoveredTopics: (topics) => { uncoveredTopics = topics; },
        });
        if (postCheck) {
          console.warn(`[ai.service] references grounding gaps remain (section path): ${postCheck.slice(0, 240)}`);
          const repaired = await repairReferencesFromCatalog(
            verifyChunk,
            result,
            toolTexts,
            uncoveredTopics,
            outlineTopics,
            repairSubject,
            entryByName,
          );
          if (repaired) {
            if (repaired.cleared) {
              for (const key of referenceKeys) {
                if (typeof result[key] === "string") result[key] = "";
              }
              result.__referencesClearedByOutage = true;
              try { onEvent?.("grounding_gap", "No matching library books were available for course topics. The reference list was left empty."); } catch (_) {}
            } else {
              console.warn(`[ai.service] references repaired from catalog (section path): kept ${repaired.kept}, restored ${repaired.restored}`);
              try { onEvent?.("repaired", `Restored ${repaired.restored} verified library books to the reference list.`); } catch (_) {}
            }
          }
        }
      }
      // Run an unconditional repair pass that is idempotent.
      // A clean verification can still contain duplicate lines or metadata drift.
      // The repair step normalizes each grounded line to its catalog citation.
      // It removes duplicate lines and keeps grounded, relevant, and unique lines.
      const repaired = await repairReferencesFromCatalog(
        verifyChunk,
        result,
        toolTexts,
        [],
        outlineTopics,
        repairSubject,
        entryByName,
      );
      if (repaired && !repaired.cleared) {
        try { onEvent?.("repaired", "Normalized references to verified library records."); } catch (_) {}
      }
      // Categorized reference variables (tools + References groups): the
      // model sometimes emits only the Tools group or a placeholder
      // References sentence. Rebuild the References group from the catalog
      // pool; repairReferencesFromCatalog's HTML branch appends it to the
      // existing Tools markup and regroups misplaced book bullets.
      for (const key of referenceKeys) {
        const entry = [...(structure.variables ?? []), ...(structure.loops ?? [])].find((e) => e?.name === key);
        if (typeof entry?.exampleContent !== "string" || entry.exampleContent.trim().length < 40) continue;
        if (typeof result[key] !== "string") continue;
        const bookCount = (result[key].match(/biblionumber=\d+/g) ?? []).length;
        const hasGroups = /<h[1-6]/i.test(result[key]);
        if (bookCount >= 10 && hasGroups) continue;
        await repairReferencesFromCatalog(
          { keys: [key], name: "references" },
          result,
          toolTexts,
          [],
          outlineTopics,
          repairSubject,
          entryByName,
        );
      }
    } catch (verifyErr) {
      console.warn("[ai.service] references verification failed (non-blocking):", verifyErr?.message);
    }
    // Humanize author spans for parity with the chunked path
    // (generate-chunked runs the same step after repair). Runs outside the
    // verify try so an outage never ships raw MARC author soup. Only author
    // spans change; titles, years, and URLs stay as verified.
    const { humanizeReferenceEntries } = require("./references/reference-humanizer");
    for (const key of referenceKeys) {
      if (typeof result[key] === "string") {
        result[key] = humanizeReferenceEntries(result[key]);
      }
    }
  }
  // Catalog honesty backstop: reference entries written with zero parseable
  // catalog entries across every lookupBook result (tool absent, outage,
  // errors, empty results) are unverifiable memory output — fail closed to
  // an honest empty section instead. Variables carrying template example
  // content are exempt: their website/organization/tool entries are
  // institutional content copied verbatim from the template, not catalog
  // citations, and an outage must not wipe them.
  const hasTemplateExampleContent = (entry) =>
    typeof entry?.exampleContent === "string" && entry.exampleContent.trim().length >= 40;
  if (parseCatalogEntries(toolTexts).length === 0) {
    for (const entry of [...(structure.variables ?? []), ...(structure.loops ?? [])]) {
      const key = entry?.name;
      if (!key || !isReferenceLikeEntry(entry)) continue;
      if (hasTemplateExampleContent(entry)) continue;
      const value = result[key];
      const hasContent =
        typeof value === "string" ? value.trim().length > 0 : Array.isArray(value) && value.length > 0;
      if (!hasContent) continue;
      console.warn(`[ai.service] catalog delivered 0 entries across ${toolTexts.length} lookupBook results; clearing unverifiable references (${key})`);
      result[key] = typeof value === "string" ? "" : [];
      result.__referencesClearedByOutage = true;
    }
  }
  stripAllEmptyRows(result, loops);

  // Remove instruction bleed for parity with the chunked path.
  // QA invariant: every generation entry point provides the same containment guarantees.
  // Apply the same rule: strip distinctive instruction words absent from course text
  // from topic text, sub-bullet by sub-bullet.
  const instructionText = String(instruction ?? "");
  if (instructionText.trim()) {
    const courseTextLower = [course?.title, course?.courseCode, effectiveCourseDescription]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    const TOPIC_FIELD = /^(topics?|content_area|content_areas?|desired_learning_outcomes|week|title)$/i;
    for (const [key, rows] of Object.entries(result)) {
      if (!Array.isArray(rows) || /outcome|grading|assessment|requirement|measure/i.test(key)) continue;
      let bled = 0;
      const scrubbed = rows
        .map((row) => {
          if (!row || typeof row !== "object") return row;
          const next = { ...row };
          for (const [field, value] of Object.entries(row)) {
            if (typeof value !== "string" || !TOPIC_FIELD.test(field)) continue;
            const lines = value.split(/\n+/);
            const kept = lines.filter((line) => isFreeOfInstructionBleed(line, instructionText, courseTextLower));
            if (kept.length !== lines.length) {
              bled += lines.length - kept.length;
              next[field] = kept.join("\n");
            }
          }
          return next;
        })
        .filter((row) =>
          row && typeof row === "object"
            ? Object.values(row).some((v) => (typeof v === "string" ? v.trim() !== "" : v != null))
            : true,
        );
      if (bled > 0) {
        console.warn(`[ai.service] instruction-bleed scrub (section path): removed ${bled} sub-bullet(s) with instruction-only vocabulary from ${key}`);
        result[key] = scrubbed;
      }
    }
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

async function generateSyllabusSuggestion(params) {
  // Settings affect generated content (semester/AY header, week ranges), so
  // they must be part of the cache key. Fetched once per request.
  let settings = null;
  try {
    settings = await require("../settings").getSettings();
  } catch (_) {}
  // Resolve courseTitle with one lookup for the cache key.
  // Generated output includes the course title.
  // A renamed course with an unchanged ID and description must not serve old cached suggestions.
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
  // QA finding: the object spread previously overwrote params.courseTitle with null.
  courseTitle = courseTitle ?? params?.courseTitle ?? null;
  // Include template and curriculum identity in the cache key.
  // A revised template or different curriculum changes output structure and wording.
  // Cached results must not cross these boundaries (QA finding).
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
