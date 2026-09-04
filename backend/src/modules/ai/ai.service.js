const { z } = require("zod");
const {
  getSystemPrompt,
  getSyllabusPrompt,
  getRevisionPrompt,
  pickFormulaHostKey,
  hasFormulaSignalKeys,
} = require("./utils/prompts");
const {
  withRetry,
  ProviderBusyError,
  looksLikeProviderBusyText,
  isProviderBusyError,
  isTransientProviderError,
  busyDelayMs,
  sleep,
} = require("./utils/retry");
const {
  buildGeminiResponseSchema,
  buildJsonShapeGuide,
  buildZodSchema,
  assertSchemaNotEmpty,
  coerceAiStringsFromStructure,
  editableLoopFields,
  isAiEnabledVariable,
  isAiEnabledLoop,
  isLoopFullyLocked,
  isOutcomeBearingLoop,
  isAlignmentStructuralLoop,
  getLoopArrayBounds,
} = require("../templates/utils/ai-template-schema");
const { poAnchorText } = require("../templates/structure/program-outcomes");
const {
  isAnchorBasedLoop: isStructuralAnchorBasedLoop,
  findAnchorField: findStructuralAnchorField,
} = require("../templates/structure/anchor-detection");
const { TERM_WEEKS } = require("../templates/utils/constants");
const { prisma } = require("../../shared/lib/db");
const { Prisma } = require("../../shared/lib/db/generated/prisma");
const { AppError } = require("../../shared/utils/AppError");
const { generateText, stepCountIs, tool } = require("ai");
const { getVercelModel, setTtfbTimeoutOverride } = require("../../shared/lib/llm-client");
const aiQueue = require("./queue");
const { embedOne, findBooksByVectorSimilarity } = require("../book-lookup");
const {
  activeLoopsFor,
  findPartialRowDefects,
  stripAllEmptyRows,
  buildQualityFeedback,
} = require("./utils/output-quality");


const CHUNK_ORDER = [
  "header",
  "courseInfo",
  "outcomes",
  "outline",
  "content",
  "alignment",
  "assessment",
  "resources",
  "policies",
];

// Hard cap on lookupBook calls per chunk/section call. Enforced twice:
// app-level counter in lookupBook.execute (returns a stop signal) and
// prepareStep tool revocation in generateOnce (removes the tool).
const MAX_BOOK_SEARCHES = 3;

// Entry label by name — used by the chunk classifier's reference regex so a
// key whose name is generic but whose label says "References" still routes to
// the references chunk.
function chunkLabelFor(name, structure) {
  const entry = [...(structure?.variables ?? []), ...(structure?.loops ?? [])].find((e) => e?.name === name);
  return entry?.label ?? "";
}

function classifyKeysToChunks(keys, structure) {
  const fallbackKeys = [
    ...(structure?.variables || []).map((v) => v.name),
    ...(structure?.loops || []).map((l) => l.name),
  ];
  const allKeys =
    keys && keys.length
      ? keys
      : Array.isArray(structure?.sectionOrder) && structure.sectionOrder.length > 0
        ? structure.sectionOrder
        : fallbackKeys;

  const varNames = new Set((structure?.variables || []).map((v) => v.name));

  const chunks = [];

  // 5. References & resources (runs LAST, after the learning plan exists, so
  // its citations can be validated against the actual weekly topics).
  // Reference-like keys leave the metadata chunk: they are the one genuinely
  // generative metadata field and need the full plan context.
  const isReferenceKey = (k) =>
    /reference|resource/i.test(`${k} ${chunkLabelFor(k, structure)}`);
  const referenceKeys = allKeys.filter((k) => isReferenceKey(k));

  // 1. Metadata & Course Info (All scalar variables)
  const metaVars = allKeys.filter(
    (k) =>
      varNames.has(k) &&
      !referenceKeys.includes(k) &&
      !/ix_course_assessment_measures|grading_system|course_requirements|cqi/i.test(k),
  );
  if (metaVars.length > 0) {
    chunks.push({ name: "metadata", keys: metaVars });
  }

  // 2. Outcomes & Alignment (defines canonical CO1..COn)
  const outcomeKeys = allKeys.filter((k) => !referenceKeys.includes(k) && /outcome|objective/i.test(k));
  if (outcomeKeys.length > 0) {
    chunks.push({ name: "outcomes", keys: outcomeKeys });
  }

  // 3. Learning Plan & Weekly Schedule
  const planKeys = allKeys.filter((k) => !referenceKeys.includes(k) && /outline|learning_plan|schedule|week/i.test(k));
  if (planKeys.length > 0) {
    chunks.push({ name: "learning_plan", keys: planKeys });
  }

  // 4. Assessment, Tasks & Grading System
  const covered = new Set([...metaVars, ...outcomeKeys, ...planKeys]);
  const assessmentKeys = allKeys.filter((k) => !covered.has(k) && !referenceKeys.includes(k));
  if (assessmentKeys.length > 0) {
    chunks.push({ name: "assessment", keys: assessmentKeys });
  }

  if (referenceKeys.length > 0) {
    chunks.push({ name: "references", keys: referenceKeys });
  }

  return chunks.filter((c) => c.keys.length > 0);
}

function estimateTokensForChunk(keys, structure) {
  // WHY: keep chunked generation bounded and row-count stable — empty shells break rendering.
  const base = 500;
  const perKey = 800;
  const isRubricChunk = keys.some((k) => /assessment|rubric/i.test(k));
  const hasRubricStructure =
    !isRubricChunk &&
    Array.isArray(structure?.variables) &&
    [...(structure.variables ?? []), ...(structure.loops ?? [])].some(
      (e) => keys.includes(e?.name) && /assessment|rubric/i.test(`${e?.label ?? ""} ${e?.aiConfig?.promptHint ?? ""}`),
    );
  const rubricBonus = isRubricChunk || hasRubricStructure ? 3000 : 0;
  const estimated = base + keys.length * perKey + rubricBonus;
  // WHY: keep chunked generation bounded and row-count stable — empty shells break rendering.
  if (isRubricChunk || hasRubricStructure) return Math.max(estimated, 6000);
  return estimated;
}

async function generateChunkWithRetry({ llmModel, systemPrompt, syllabusPrompt, zodSchema, structure, schemaOptions, tools, maxTokens, attempt = 0, toolCollector, usageCollector, parallelStrike = null, temperature = 0.2 }) {
  const MAX_RETRIES = 2; // non-busy errors keep the original short retry budget
  const BUSY_MAX_RETRIES = 4;
  const TTFB_TIMEOUT_ERR = /LLM TTFB timeout/i;
  let lastErr;
  let validationFeedback = "";
  let attemptTools = tools;
  let triedForcedFinal = false;
  for (let i = 0; i <= BUSY_MAX_RETRIES; i++) {
    const attemptStartedAt = Date.now();
    try {
      const out = await generateOnce({
        llmModel,
        systemPrompt,
        syllabusPrompt: syllabusPrompt + validationFeedback,
        zodSchema,
        structure,
        schemaOptions,
        tools: attemptTools,
        maxTokens,
        toolCollector,
        usageCollector,
        temperature,
      });
      if (i > 0) console.warn(`[ai.service] chunk attempt ${i} succeeded in ${((Date.now() - attemptStartedAt) / 1000).toFixed(1)}s`);
      return out;
    } catch (err) {
      lastErr = err;
      // Validation rejections must reach the model: the Zod message names the
      // exact required row count ("Array must contain exactly N element(s)") —
      // feed it back verbatim so retries can match pinned row counts.
      if (/AI output failed validation|AI returned invalid JSON/.test(String(err?.message))) {
        validationFeedback = `\n\nPREVIOUS OUTPUT REJECTED \u2014 ${err.message}. Regenerate every rejected array with EXACTLY the row count stated in the OUTPUT JSON SHAPE.`;
      }
      // Provider concurrency ceiling: a TTFB timeout while a sibling request is
      // in flight means the relay queues concurrent calls instead of serving
      // them (measured: single-stream chunks always succeed, parallel pairs
      // hang headerless 100% of the time on two different free relays).
      // Retrying the same 2-wide pattern can never succeed while the limit
      // binds, so tell the scheduler to degrade to sequential immediately and
      // rethrow without burning the busy backoff ladder.
      if (parallelStrike && TTFB_TIMEOUT_ERR.test(String(err?.message))) {
        parallelStrike.hit = true;
        throw err;
      }
      // Tool-budget exhaustion: don't burn another full agent loop — finalize
      // WITHOUT tools, feeding back the books already collected. One shot.
      if (err?.status === "AI_TOOL_BUDGET_EXHAUSTED" && !triedForcedFinal) {
        triedForcedFinal = true;
        attemptTools = {};
        const collected = (Array.isArray(toolCollector) ? toolCollector : []).join("\n").slice(0, 6000);
        validationFeedback = `\n\nTOOL BUDGET EXHAUSTED \u2014 no more searches. Produce the final JSON NOW using these collected book results (cite only these, verbatim):\n${collected}`;
        console.warn(`[ai.service] tool budget exhausted; forced no-tool finalization`);
        continue;
      }
      const isBusy = isTransientProviderError(err);
      const maxRetries = isBusy ? BUSY_MAX_RETRIES : MAX_RETRIES;
      console.warn(`[ai.service] chunk attempt ${i} failed in ${((Date.now() - attemptStartedAt) / 1000).toFixed(1)}s (busy=${isBusy}): ${String(err?.message).slice(0, 160)}`);
      if (i === maxRetries) throw err;
      await sleep(isBusy ? busyDelayMs(i) : 500 * (i + 1));
    }
  }
  throw lastErr;
}

// ≤3 catalog-search queries for the references chunk, derived from the actual
// learning-plan topics so citations cover what the course teaches. Falls back
// to the course title when no plan rows exist yet.
function topicQueriesFrom(accumulatedContext) {
  const MAX_TOPIC_QUERIES = 3;
  const planRows = Object.entries(accumulatedContext ?? {}).find(([, v]) => Array.isArray(v) && v.length > 0 && v.every((r) => r && typeof r === "object"));
  const topics = [];
  if (planRows) {
    const [loopName, rows] = planRows;
    const isPlanLoop = /outline|learning_plan|schedule|week/i.test(loopName);
    if (isPlanLoop) {
      for (const row of rows) {
        const topic =
          (typeof row?.content_area === "string" && row.content_area.trim()) ||
          (typeof row?.topic === "string" && row.topic.trim()) ||
          "";
        if (topic && !topics.includes(topic)) topics.push(topic);
      }
    }
  }
  if (topics.length === 0) return null;
  // Evenly sample across the term: first, middle, last thirds surface the
  // term's arc better than the first N consecutive weeks.
  if (topics.length <= MAX_TOPIC_QUERIES) return topics;
  const step = (topics.length - 1) / (MAX_TOPIC_QUERIES - 1);
  const picked = [];
  for (let i = 0; i < MAX_TOPIC_QUERIES; i++) {
    const t = topics[Math.round(i * step)];
    if (!picked.includes(t)) picked.push(t);
  }
  return picked.length > 0 ? picked : topics.slice(0, MAX_TOPIC_QUERIES);
}

async function generateFullChunked({ llmModel, basePromptArgs, structure, schemaOptions, tools, lookupBudget, contextSections, lockedFields, onProgress }) {
  // sectionOrder holds the real content keys (variable/loop names) when the
  // template is classification-enriched; fallback to variables and loops.
  const fallbackKeys = [
    ...(structure?.variables || []).map((v) => v.name),
    ...(structure?.loops || []).map((l) => l.name),
  ];
  const allKeys =
    Array.isArray(structure?.sectionOrder) && structure.sectionOrder.length > 0
      ? structure.sectionOrder
      : fallbackKeys;
  const chunks = classifyKeysToChunks(allKeys, structure);
  let accumulatedContext = { ...contextSections };
  let mergedResult = {};
  const loops = activeLoopsFor(structure, { ...schemaOptions, mode: "full" });
  const warnState = { warnedNoFormulaHost: false };
  const stepNames = chunks.map((c) => c.name);
  const doneSet = new Set();
  const emitProgress = () => {
    try {
      const current = stepNames.find((n) => !doneSet.has(n)) ?? null;
      onProgress?.({ steps: stepNames, done: stepNames.filter((n) => doneSet.has(n)), current, total: chunks.length });
    } catch (_) {}
  };
  const chunkEntryByName = new Map(
    [...(structure?.variables ?? []), ...(structure?.loops ?? [])].map((e) => [e?.name, e]),
  );
  const chunkNeedsToolsFor = (chunk) =>
    Object.keys(tools ?? {}).length > 0 &&
    chunk.keys.some((k) => /reference|resource/i.test(`${k} ${chunkEntryByName.get(k)?.label ?? ""}`));

  // One chunk end-to-end: prompts → generate → quality review → strip.
  // Reads only its tier snapshot (tierContext) plus append-only shared state
  // (toolTexts pushes, warnState flag); merging happens in the caller so
  // parallel tiers stay race-free. Chunk key sets are disjoint by
  // construction, so post-hoc merges are order-independent.
  const runChunk = async (chunk, tierContext, { parallel = false, seedTopics = null } = {}) => {
    const chunkTokens = estimateTokensForChunk(chunk.keys, structure);
    const chunkStartedAt = Date.now();
    // Per-chunk collector: parallel chunks sharing one array made the
    // "book lookups used" log cross-attribute between siblings (metadata's
    // 3 lookups appeared on outcomes). Sequential jobs still accumulate
    // cross-chunk book context via the merged result, not this log.
    const chunkToolTexts = [];
    const chunkUsage = [];
    if (lookupBudget) lookupBudget.count = 0;
    // WHY: keep chunked generation bounded and row-count stable — empty shells break rendering.
    const { getSyllabusPrompt, getRevisionPrompt } = require("./utils/prompts");
    const formulaHostKey = pickFormulaHostKey({ structure, includeKeys: chunk.keys, lockedFields });
    if (!formulaHostKey && !warnState.warnedNoFormulaHost) {
      warnState.warnedNoFormulaHost = true;
      if (hasFormulaSignalKeys(structure)) {
        console.warn("[ai.service] grade formula: no unlocked host key in scope for any chunk \u2014 skipping formula placement");
      }
    }
    const promptArgs = { ...basePromptArgs, includeKeys: chunk.keys, contextSections: tierContext, structure, formulaHostKey, lockedFields };
    // References chunk: seed the mandatory catalog queries with the actual
    // learning-plan topics (content_area of the generated weekly rows).
    if (seedTopics && chunk.name === "references") {
      promptArgs.mandatoryBookQueries = seedTopics;
    }
    const buildChunkPrompt = (extraFeedback) => {
      const base = basePromptArgs.isRevision ? getRevisionPrompt(promptArgs) : getSyllabusPrompt(promptArgs);
      return extraFeedback ? base + extraFeedback : base;
    };
    let syllabusPrompt = buildChunkPrompt(false);
    // WHY: keep chunked generation bounded and row-count stable — empty shells break rendering.
    const chunkSchemaOptions = { ...schemaOptions, mode: "segment", includeKeys: chunk.keys, targetSection: undefined };
    const chunkZodSchema = buildZodSchema(structure, chunkSchemaOptions);
    // Scope the book-lookup tool to chunks that actually carry reference-like
    // keys. The shared system prompt otherwise orders "multiple subtopic
    // searches" on every chunk, and a slow provider burns minutes in the tool
    // loop (up to 15 steps) before emitting JSON — or emits chatter instead.
    const chunkNeedsTools = chunkNeedsToolsFor(chunk);
    const chunkSystemPrompt = getSystemPrompt({
      mock_curriculum: basePromptArgs.mock_curriculum,
      currentYear: new Date().getFullYear(),
      selectedPO: basePromptArgs.selectedPO,
      jsonShapeGuide: buildJsonShapeGuide(structure, chunkSchemaOptions),
      structure,
      useToolLookup: chunkNeedsTools,
      lockedFields,
      courseTitle: basePromptArgs.courseTitle,
      courseCode: basePromptArgs.courseCode,
      courseDescription: basePromptArgs.courseDescription,
    });
    const chunkTools = chunkNeedsTools ? tools : {};
    // References chunk is a transcription task (copy Citation lines verbatim)
    // — greedy decoding; everything else keeps the creative default.
    const chunkTemperature = chunk.name === "references" ? 0 : 0.2;
    let result = await generateChunkWithRetry({
      llmModel,
      systemPrompt: chunkSystemPrompt,
      syllabusPrompt,
      zodSchema: chunkZodSchema,
      structure,
      schemaOptions: chunkSchemaOptions,
      tools: chunkTools,
      maxTokens: Math.min(Math.max(chunkTokens, 4000), 16000),
      toolCollector: chunkToolTexts,
      usageCollector: chunkUsage,
      temperature: chunkTemperature,
      // Strike only applies to parallel attempts: a TTFB timeout with a
      // sibling in flight means the relay queues concurrent calls. Solo
      // timeouts are ordinary provider slowness and retry normally.
      parallelStrike: parallel ? parallelStrike : null,
    });

    // Output review: reject chunks whose loop rows are all-empty shells or
    // mostly-empty ("partial") rows; retry once with explicit feedback naming
    // the defective loops/rows, then strip all-empty rows as a last resort.
    const allEmptyRow = (row) => Object.values(row ?? {}).every((v) => typeof v !== "string" || v.trim() === "");
    const hasEmptyRows = (value) => Array.isArray(value) && value.length > 0 && value.some((row) => allEmptyRow(row));
    const stripAllEmptyRowsFrom = (obj) => {
      for (const k of chunk.keys) {
        if (Array.isArray(obj[k])) obj[k] = obj[k].filter((row) => !allEmptyRow(row));
      }
    };
    const defectsIn = (obj) =>
      findPartialRowDefects(Object.fromEntries(chunk.keys.filter((k) => k in obj).map((k) => [k, obj[k]])), loops)
        .concat(chunk.keys.flatMap((k) => (hasEmptyRows(obj[k]) ? [{ key: k, rowIndex: -1 }] : [])));
    let defects = defectsIn(result);
    // References chunk only: grounded-citation checks. Zero lookups means the
    // model wrote references from memory (measured live on a tolerant provider);
    // topic coverage + KOHA share are verified against the vector DB.
    let refFeedback = "";
    if (chunk.name === "references") {
      refFeedback = await verifyReferencesCoverage(chunk, result, {
        seedTopics,
        toolTexts: chunkToolTexts,
      });
    }
    if (defects.length > 0 || refFeedback) {
      const retryPrompt = buildChunkPrompt(
        (defects.length > 0 ? buildQualityFeedback({ partialDefects: defects }) : "") + refFeedback,
      );
      try {
        const retryResult = await generateChunkWithRetry({
          llmModel,
          systemPrompt: chunkSystemPrompt,
          syllabusPrompt: retryPrompt,
          zodSchema: chunkZodSchema,
          structure,
          schemaOptions: chunkSchemaOptions,
          tools: chunkTools,
          maxTokens: Math.min(Math.max(chunkTokens, 4000), 16000),
          toolCollector: chunkToolTexts,
          usageCollector: chunkUsage,
          temperature: chunkTemperature,
          parallelStrike: parallel ? parallelStrike : null,
        });
        for (const k of chunk.keys) {
          if (
            result[k] !== undefined &&
            retryResult[k] !== undefined &&
            defectsIn({ [k]: retryResult[k] }).length < defectsIn({ [k]: result[k] }).length
          ) {
            result[k] = retryResult[k];
          }
        }
        // Retry may have fixed grounding defects the row checks can't see —
        // accept its reference text wholesale when the first pass was flagged,
        // then deterministically repair: keep grounded lines, replace the rest
        // with verified catalog books (the lockedFields principle — real data
        // wins over model memory when the provider won't obey citation rules).
        if (refFeedback) {
          for (const k of chunk.keys) {
            if (retryResult[k] !== undefined) result[k] = retryResult[k];
          }
          const postCheck = await verifyReferencesCoverage(chunk, result, { seedTopics, toolTexts: chunkToolTexts, final: true });
          if (postCheck) {
            console.warn(`[ai.service] references grounding gaps remain: ${String(postCheck).slice(0, 300)}`);
            const repaired = repairReferencesFromCatalog(chunk, result, chunkToolTexts);
            if (repaired) console.warn(`[ai.service] references repaired from catalog: kept ${repaired.kept} grounded lines, restored ${repaired.restored} catalog entries`);
          }
        }
      } catch (retryErr) {
        console.warn("[ai.service] partial-row retry failed; keeping first output:", retryErr?.message);
      }
    }
    stripAllEmptyRowsFrom(result);
    const remainingDefects = defectsIn(result).filter((d) => d.rowIndex >= 0);
    if (remainingDefects.length > 0) {
      console.warn("[ai.service] partial rows left as-is:", JSON.stringify(remainingDefects));
    }

    // WHY: prompt-only — vocab/style is enforced via prompt guardrails, not regex retry.

    // WHY: prompt-only — reference fidelity is prompt-driven via lookupBook instructions; no regex retry.

    // WHY: prompt-only — rubric prose (15-30w) enforced via prompt fence, not regex retry.

    console.warn(
      `[ai.service] chunk ${chunk.name} (${chunk.keys.length} keys, cap ${Math.min(Math.max(chunkTokens, 4000), 16000)}tok) done in ${((Date.now() - chunkStartedAt) / 1000).toFixed(1)}s, book lookups used: ${chunkToolTexts.length}, tokens in/out: ${chunkUsage.map((u) => `${u?.inputTokens ?? "?"}→${u?.outputTokens ?? "?"}`).join("+") || "n/a"}`,
    );
    return result;
  };

  const mergeChunk = (chunk, result) => {
    mergedResult = { ...mergedResult, ...result };
    accumulatedContext = { ...accumulatedContext, ...result };
    doneSet.add(chunk.name);
    emitProgress();
  };

  // Shared degrade signal: flipped when a chunk times out on TTFB while a
  // sibling request is in flight (provider queues concurrent calls). Once
  // set, every remaining tier runs sequentially for the rest of this job.
  const parallelStrike = { hit: false };
  const PARALLEL_TTFB_MS = Number(process.env.AI_PARALLEL_TTFB_MS) || 60000;

  // Runs one tier, merging results (and sequentially rerunning chunks that
  // failed under the parallel attempt) into the shared state. Resolves when
  // every chunk in the tier is merged or thrown.
  const runParallelTier = async (tier) => {
    if (tier.length === 1) {
      mergeChunk(tier[0], await runChunk(tier[0], accumulatedContext));
      return;
    }
    setTtfbTimeoutOverride(PARALLEL_TTFB_MS);
    try {
      const tierContext = { ...accumulatedContext };
      const pairs = await Promise.all(
        tier.map(async (chunk) => {
          try {
            return [chunk, await runChunk(chunk, tierContext, { parallel: true })];
          } catch (err) {
            // Keep the sibling alive; the degrade path below reruns this
            // chunk sequentially with fresh accumulated context.
            return [chunk, err];
          }
        }),
      );
      // Parallel attempts are done: restore the solo deadline before any
      // sequential reruns below (degraded chunks deserve the full 120s).
      setTtfbTimeoutOverride(null);
      const okPairs = [];
      const failedChunks = [];
      for (const [chunk, res] of pairs) {
        if (res instanceof Error) failedChunks.push(chunk);
        else okPairs.push([chunk, res]);
      }
      // Merge successes first so sequential reruns see their context.
      for (const [chunk, res] of okPairs) mergeChunk(chunk, res);
      if (failedChunks.length > 0) {
        if (parallelStrike.hit) {
          console.warn(`[ai.service] parallel tier degraded to sequential (${failedChunks.map((c) => c.name).join(", ")} failed on concurrent TTFB timeout)`);
        }
        for (const chunk of failedChunks) {
          mergeChunk(chunk, await runChunk(chunk, accumulatedContext));
        }
      }
    } finally {
      setTtfbTimeoutOverride(null);
    }
  };

  // Two-tier DAG: metadata/outcomes stay sequential (later chunks cite CO
  // numbers and course facts); learning_plan + assessment run in parallel.
  // Both tier-2 chunks need outcomes + metadata, but not each other: weeks,
  // midterm and care-week facts are deterministic term settings present in
  // every chunk system prompt, and CO references come from tier 1.
  const tier2Start = chunks.findIndex((c) => c.name === "learning_plan" || c.name === "assessment");
  const tier1 = tier2Start === -1 ? chunks : chunks.slice(0, tier2Start);
  const tier2 = tier2Start === -1 ? [] : chunks.slice(tier2Start);
  emitProgress();
  // Tier 1 runs in parallel only for the known-independent pair: outcomes
  // builds from static course inputs (description + POs + draft contents),
  // never from metadata's generated output — titles/codes echo the same
  // static inputs, and references are irrelevant to outcomes. Anything else
  // stays sequential, as does any tier with two tool-carrying chunks (the
  // shared lookup budget cannot race).
  const tier1Parallel =
    tier1.length === 2 &&
    tier1[0].name === "metadata" &&
    tier1[1].name === "outcomes" &&
    tier1.filter((c) => chunkNeedsToolsFor(c)).length < 2;
  if (tier1Parallel) {
    await runParallelTier(tier1);
  } else {
    for (const chunk of tier1) {
      mergeChunk(chunk, await runChunk(chunk, accumulatedContext));
    }
  }
  if (tier2.length > 0) {
    // Two tool-carrying chunks in one parallel tier would race the shared
    // lookup budget — unreachable in practice (reference vars classify into
    // tier 1, reference loops into assessment), but stay sequential if so,
    // with live accumulation exactly like the old linear chain.
    if (tier2.filter((c) => chunkNeedsToolsFor(c)).length > 1 || parallelStrike.hit) {
      // Sequential: either a tool race, or a previous parallel tier already
      // hit the provider's concurrency ceiling — no more parallel attempts
      // for the rest of this job.
      for (const chunk of tier2) {
        mergeChunk(chunk, await runChunk(chunk, accumulatedContext));
      }
    } else {
      await runParallelTier(tier2);
    }
  }
  // References run last, sequential, AFTER the learning plan exists — its
  // citations are seeded from and validated against the actual weekly topics.
  const referencesChunk = chunks.find((c) => c.name === "references");
  if (referencesChunk) {
    mergeChunk(referencesChunk, await runChunk(referencesChunk, accumulatedContext, { seedTopics: topicQueriesFrom(accumulatedContext) }));
  }
  return mergedResult;
}
// ---------------------------------------------------------------------------
// References grounding: zero-lookup check, per-topic content coverage via the
// book_chunk vector store, and the CSPC-KOHA majority rule (≥10 KOHA / ≤5
// supplementary of ~15 entries). Returns feedback text for the single retry,
// or "" when the chunk passes. `final` mode only reports (no retry demanded).
// ---------------------------------------------------------------------------
const KOHA_TAG = "CSPC_LIBRARY";
const KOHA_MIN_CITES = 10;
const SUPP_MAX_CITES = 5;

// Cited titles parsed from the reference text: normalize then substring-match
// against the tool-returned book titles.
function normalizeTitle(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Citation lines from the reference text (raw, unmodified) — matching happens
// against tool-returned titles with bidirectional substring containment, since
// "Authors. Year. Title. Publisher." lines carry title+publisher in one string.
function citationLinesFrom(result, chunk) {
  const texts = chunk.keys.map((k) => (typeof result[k] === "string" ? result[k] : JSON.stringify(result[k] ?? "")));
  return texts
    .join("\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 20);
}

async function verifyReferencesCoverage(chunk, result, { seedTopics, toolTexts = [], final = false }) {
  const problems = [];

  // 1. Zero-lookup guard: references MUST come from real catalog results.
  if (toolTexts.length === 0) {
    return "\n\nCITATION GROUNDING REJECTED — you performed ZERO lookupBook searches. References must be grounded in catalog results: call lookupBook with each mandatory topic query FIRST, then cite only returned books.";
  }

  const citationLines = citationLinesFrom(result, chunk);

  // Bidirectional title match: a citation line grounds when it and a tool
  // title overlap by substring either way ("Authors. Year. Title. Publisher."
  // lines embed the title, so exact-segment matching is too strict).
  const lineGroundsToolTitle = (line, toolTitle) => {
    const l = normalizeTitle(line);
    const t = normalizeTitle(toolTitle).slice(0, 40);
    if (!l || !t) return false;
    return l.includes(t) || t.includes(l.slice(0, 40));
  };

  // 2. Topic coverage: every seeded topic needs ≥1 cited KOHA book whose
  // CONTENT (book_chunk embeddings) matches the topic; supplementary fallback
  // when KOHA genuinely lacks the topic.
  if (Array.isArray(seedTopics) && seedTopics.length > 0 && citationLines.length > 0) {
    const { searchChunks } = require("../book-lookup");
    const uncovered = [];
    const suppFilled = [];
    for (const topic of seedTopics) {
      try {
        const kohaMatches = await searchChunks(topic, { limit: 5, minSimilarity: 0.3, sourceTag: KOHA_TAG });
        const covered = kohaMatches.some((r) => citationLines.some((l) => lineGroundsToolTitle(l, r.bookTitle)));
        if (covered) continue;
        const suppMatches = await searchChunks(topic, { limit: 5, minSimilarity: 0.3 });
        const suppCovered = suppMatches.some((r) => citationLines.some((l) => lineGroundsToolTitle(l, r.bookTitle)));
        if (!suppCovered) uncovered.push({ topic, kohaTop: kohaMatches.slice(0, 3).map((r) => r.bookTitle) });
        else suppFilled.push(topic);
      } catch (err) {
        console.warn("[ai.service] topic coverage check failed:", err?.message);
      }
    }
    if (uncovered.length > 0 && !final) {
      problems.push(
        `CITED BOOKS DO NOT COVER THE COURSE TOPICS. For each topic below, replace or add a citation to a book whose content matches it (top matching CSPC library books listed):\n` +
          uncovered.map((u) => `- "${u.topic}" → suggested: ${u.kohaTop.join("; ") || "(no KOHA content match — use best supplementary match)"}`).join("\n"),
      );
    }
    if (uncovered.length > 0 && final) {
      problems.push(`topics uncovered after retry: ${uncovered.map((u) => u.topic).join(", ")}`);
    }
    if (suppFilled.length > 0 && !final) {
      // Acceptable by policy — surfaced for the log, not the retry feedback.
      problems.push(`__log_only__topics filled by supplementary books (KOHA lacks them): ${suppFilled.join(", ")}`);
    }
  }

  // 3. Grounded-citation + KOHA majority checks. Two matching signals, in
  // order of authority: catalog URL/DOI (exact — the prompt requires the
  // entry to carry the tool's sourceUrl or DOI) and normalized title
  // (fallback; imported KOHA titles carry catalog punctuation the model may
  // normalize away, so URL matching decides when present).
  const toolTitles = new Map(); // normalized title -> isKoha
  const toolLinks = new Map(); // biblionumber/DOI id -> isKoha
  for (const text of toolTexts) {
    for (const line of String(text).split("\n")) {
      const sourceMatch = line.match(/SOURCE:\s*([A-Z_+|]+?)\s*\|/);
      if (!sourceMatch) continue;
      const isKoha = /CSPC_LIBRARY/i.test(sourceMatch[1]);
      const title = line.match(/\d+\.\s*Title:\s*([^|]+)/)?.[1]?.trim();
      if (title) toolTitles.set(normalizeTitle(title), isKoha);
      const linkId =
        line.match(/biblionumber=(\d+)/)?.[1] ? `b:${line.match(/biblionumber=(\d+)/)[1]}` : line.match(/DOI:\s*(\S+)/)?.[1] ? `d:${line.match(/DOI:\s*(\S+)/)[1].toLowerCase()}` : null;
      if (linkId) toolLinks.set(linkId, isKoha);
    }
  }
  if (toolTitles.size > 0 || toolLinks.size > 0) {
    let kohaCites = 0;
    let suppCites = 0;
    const fabricated = [];
    for (const line of citationLines) {
      // URL/DOI first — exact, no false negatives.
      const biblio = line.match(/biblionumber=(\d+)/)?.[1];
      // DOIs contain dots — capture the full token, then strip one trailing period.
      const doiRaw = line.match(/(?:doi\.org\/|DOI:\s*)(\S+)/)?.[1];
      const doi = doiRaw ? doiRaw.replace(/\.$/, "") : null;
      const citedLink = biblio ? `b:${biblio}` : doi ? `d:${String(doi).toLowerCase().replace(/[.]$/, "")}` : null;
      const linkMatch = citedLink ? toolLinks.get(citedLink) : undefined;
      if (linkMatch !== undefined) {
        if (linkMatch) kohaCites++;
        else suppCites++;
        continue;
      }
      const titleMatch = [...toolTitles.keys()].find((k) => lineGroundsToolTitle(line, k));
      if (titleMatch) {
        if (toolTitles.get(titleMatch)) kohaCites++;
        else suppCites++;
        continue;
      }
      fabricated.push(line);
    }
    // Anti-fabrication: every citation line must ground in the tool results.
    // Inventing plausible-sounding entries (e.g. a nonexistent campus press)
    // to satisfy the KOHA quota is the measured failure mode.
    if (!final && fabricated.length > 0) {
      problems.push(
        `FABRICATED CITATIONS REJECTED — these entries do NOT appear in any lookupBook result and must be removed or replaced with actual returned books:\n${fabricated.slice(0, 15).map((t) => `- ${t}`).join("\n")}`,
      );
    }
    if (final && fabricated.length > 0) {
      problems.push(`citations not in tool results: ${fabricated.length}`);
    }
    if (!final && (kohaCites < KOHA_MIN_CITES || suppCites > SUPP_MAX_CITES)) {
      problems.push(
        `CITATION SOURCE BALANCE REJECTED — provide ~15 entries total: at least ${KOHA_MIN_CITES} from CSPC_LIBRARY (campus library) results and at most ${SUPP_MAX_CITES} from supplementary sources. Current: ${kohaCites} campus-library / ${suppCites} supplementary out of ${citationLines.length} entries. The lookupBook results are sorted campus-library-first — cite more of the CSPC_LIBRARY entries and drop non-returned books. Do NOT pad the list beyond 15 entries.`,
      );
    }
    if (final) {
      problems.push(`koha share: ${kohaCites} campus / ${suppCites} supplementary`);
    }
  }

  if (final) return problems.length > 0 ? problems.join("; ") : "";
  const actionable = problems.filter((p) => !p.startsWith("__log_only__"));
  if (problems.some((p) => p.startsWith("__log_only__"))) {
    console.warn(`[ai.service] ${problems.find((p) => p.startsWith("__log_only__")).replace("__log_only__", "")}`);
  }
  return actionable.join("\n");
}

// Deterministic last-resort repair when the model still fabricates after the
// retry: keep only citation lines that ground in tool results, then fill the
// list back to the template floor with verified catalog books (KOHA first,
// supplementary fill). Mutates and returns null when nothing was repairable.
function repairReferencesFromCatalog(chunk, result, toolTexts) {
  // Books the tool returned, in result order. Citation: lines (pre-composed
  // by formatReferenceBooks) are the preferred restore text — already in the
  // exact output format, including the catalog URL.
  const catalogEntries = [];
  for (const text of toolTexts) {
    for (const line of String(text).split("\n")) {
      const title = line.match(/\d+\.\s*Title:\s*([^|]+)/)?.[1]?.trim();
      if (!title) continue;
      const link = line.match(/\| URL: (\S+)/)?.[1] || line.match(/\| DOI: (\S+)/)?.[1];
      catalogEntries.push({
        title,
        citation: line.match(/\| Citation: ([^|]+)/)?.[1]?.trim(),
        link,
        isKoha: /CSPC_LIBRARY/i.test(line.match(/SOURCE:\s*([A-Z_+|]+?)\s*\|/)?.[1] || ""),
      });
    }
  }
  if (catalogEntries.length === 0) return null;

  const usedTitles = new Set();
  const takeFrom = (pool, want) => {
    const out = [];
    for (const e of pool) {
      if (out.length >= want) break;
      const nt = normalizeTitle(e.title);
      if (usedTitles.has(nt)) continue;
      usedTitles.add(nt);
      // Citation: lines are pre-composed by formatReferenceBooks — use them
      // verbatim; fall back to the bare title otherwise.
      out.push(e.citation || `${e.title}.`);
    }
    return out;
  };

  for (const key of chunk.keys) {
    if (typeof result[key] !== "string") continue;
    const lines = result[key].split("\n").map((l) => l.trim()).filter((l) => l.length > 20);
    // Keep lines grounded in tool results — by exact catalog link first,
    // then by title containment.
    const grounded = [];
    const matchedEntries = new Set();
    for (const l of lines) {
      const nl = normalizeTitle(l);
      const byLink = l.match(/biblionumber=(\d+)/)?.[1]
        ? catalogEntries.find((c) => c.link && c.link.includes(`biblionumber=${l.match(/biblionumber=(\d+)/)[1]}`))
        : null;
      const e =
        byLink ||
        catalogEntries.find((c) => {
          const t = normalizeTitle(c.title).slice(0, 40);
          return t && (nl.includes(t) || t.includes(nl.slice(0, 40)));
        });
      if (e) {
        grounded.push(l);
        matchedEntries.add(e);
        usedTitles.add(normalizeTitle(e.title));
      }
    }
    const kohaKept = catalogEntries.filter((e) => matchedEntries.has(e) && e.isKoha).length;
    const kept = grounded.length;
    // Fill: KOHA first until the ≥10 campus rule is met, then reach ~15 total.
    const kohaNeeded = Math.max(0, KOHA_MIN_CITES - kohaKept);
    const totalNeeded = Math.max(0, 15 - kept);
    const kohaPool = catalogEntries.filter((e) => e.isKoha);
    const suppPool = catalogEntries.filter((e) => !e.isKoha);
    const restored = [
      ...takeFrom(kohaPool, kohaNeeded),
      ...takeFrom(suppPool, Math.max(0, totalNeeded - kohaNeeded)),
      // KOHA pool short of the floor (thin campus coverage): fill from supp.
      ...takeFrom(suppPool, kohaNeeded),
    ];
    if (kept === 0 && restored.length === 0) continue;
    result[key] = [...grounded, ...restored].join("\n");
    return { kept, restored: restored.length };
  }
  return null;
}

function formatReferenceBooks(books) {
  if (!Array.isArray(books) || books.length === 0) return "";
  const authorNames = (value) =>
    Array.isArray(value)
      ? value.map((a) => (typeof a === "string" ? a : a?.name)).filter(Boolean).join(", ")
      : typeof value === "string"
        ? value
        : "";
  const firstSourceUrl = (value) =>
    Array.isArray(value) ? value.find(Boolean) : undefined;
  const rawDataDoi = (value) => {
    if (!value || typeof value !== "object") return undefined;
    return value.doi ?? value.DOI ?? value.Doi;
  };
  return books
    .map((b, i) => {
      // Book table exposes the true publication year as publishYear (no
      // "year" column); sourceUrls is a JSON array; doi lives in rawData.
      const authors = authorNames(b.authors);
      const year = b.publishYear ?? b.year;
      const url = firstSourceUrl(b.sourceUrls);
      const doi = rawDataDoi(b.rawData);
      const tags = Array.isArray(b.sourceTags) ? b.sourceTags : [];
      const parts = [`SOURCE: ${tags.length > 0 ? tags.join("+") : "UNKNOWN"}`, `${i + 1}. Title: ${b.title || "(untitled)"}`];
      if (authors) parts.push(`Authors: ${authors}`);
      if (year) parts.push(`Year: ${year}`);
      else parts.push("Year: (unknown)");
      if (b.publisher) parts.push(`Publisher: ${b.publisher}`);
      if (url) parts.push(`URL: ${url}`);
      if (doi) parts.push(`DOI: ${doi}`);
      // Pre-composed bibliographic entry: selection beats generation for
      // flash-class models — the prompt orders them to copy this line verbatim.
      const link = url || (doi ? `https://doi.org/${doi}` : null);
      const citation = [
        authors || b.publisher || "(no author)",
        year || "(unknown year)",
        b.title || "(untitled)",
        b.publisher || "",
        link || "",
      ]
        .filter((s) => s !== "")
        .join(". ")
        .replace(/\.\./g, ".")
        .replace(/[.,;:]+$/, "")
        .concat(".");
      parts.push(`Citation: ${citation}`);
      return parts.join(" | ");
    })
    .join("\n");
  }

  /**
   * Run one full syllabus generation:
 * 1. Resolve course context (from syllabusId or direct course params)
 * 2. If the template has a references/resource loop, pre-fetch books from the catalog
 * 3. Build schema + prompts (with fetched books if available)
 * 4. Call LLM through queue + retry
 * 5. Validate, pick section if needed, return
 */
function isEmptyRow(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return true;
  return Object.values(row).every((v) => v == null || (typeof v === "string" && v.trim() === ""));
}

// WHY: pin row counts to instructor's PO selection — creation-aware anchoring so matrix matches selected POs.
function deriveCreationAnchors(structure, lockedFields, contents, selectedProgramOutcomes = []) {
  const resolvedLockedFields = { ...(lockedFields ?? {}) };
  const expectedLoopRowCounts = {};
  const selectedPOs = Array.isArray(selectedProgramOutcomes) ? selectedProgramOutcomes.filter(Boolean) : [];
  const anchoredPOCount = resolveAnchoredPoCount(structure, contents, selectedPOs);
  let pinnedAny = false;
  for (const loop of structure?.loops ?? []) {
    // Structural detection: alignment loops pin to PO count via outcome+indicator/assessment fields, not name regex
    const isAlignmentLoop = isAlignmentStructuralLoop(loop) || isOutcomeBearingLoop(loop);
    if (isAlignmentLoop && anchoredPOCount > 0) {
      expectedLoopRowCounts[loop.name] = anchoredPOCount;
      pinnedAny = true;
      continue;
    }
    if (!isStructuralAnchorBasedLoop(loop)) {
      const rows = Array.isArray(contents?.[loop.name]) ? contents[loop.name] : [];
      // Non-anchor loops (e.g., learning_plan) should be driven by template rowSpan,
      // not current row count. Only pin when there are multiple rows of actual user content.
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
    const usable = rows.filter((r) => typeof r?.[anchorField.name] === "string" && r[anchorField.name].trim());
    if (usable.length > 0) {
      expectedLoopRowCounts[loop.name] = usable.length;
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

  if (mode === "segment" && (!Array.isArray(includeKeys) || includeKeys.length === 0)) {
    throw new AppError("At least one section is required for selected-section generation", 400);
  }

  const lockedFieldsForRun = template?.lockedFields ?? {};
  // Anchors resolved from the syllabus's current contents win over the static
  // template snapshot; keys (locked names) are identical either way.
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
    console.warn("[ai.service] grade formula: no unlocked host key in scope \u2014 skipping formula placement");
  }

  const responseSchema = buildGeminiResponseSchema(structure, schemaOptions);
  try {
    assertSchemaNotEmpty(responseSchema, mode, schemaOptions.targetSection);
  } catch (error) {
    throw new AppError(error.message ?? "Invalid AI template schema", 400);
  }

  const zodSchema = buildZodSchema(structure, schemaOptions);
  // Full schemaOptions (lockedFields + expectedLoopRowCounts) so the shape
  // guide matches the enforced zod schema: locked loops excluded, pinned loops
  // shown with their exact row count.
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
    systemSettings = await require("../settings/settings.service").get();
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

  // Register the book-lookup tool when any AI-enabled template entry (loop or
  // variable) looks reference-like, or the client explicitly requested it.
  const isReferenceLike = (entry) =>
    /reference|resource/i.test(`${entry?.name ?? ""} ${entry?.label ?? ""}`);
  const includesReferences =
    withBookLookup === true ||
    (structure.loops ?? []).some((l) => isAiEnabledLoop(l) && isReferenceLike(l)) ||
    (structure.variables ?? []).some((v) => isAiEnabledVariable(v) && isReferenceLike(v));

  const tools = {};
  // Hard per-chunk search budget (reset before each chunked/section call).
  // Returned as a normal result — never thrown — so the model reads it as a
  // state signal ("stop, finalize") instead of a tool failure to retry.
  const lookupBudget = { count: 0 };
  if (includesReferences) {
    tools.lookupBook = tool({
      description: "Search the library catalog for textbooks related to a course topic. Use this to find authoritative references for each major topic area.",
      inputSchema: z.object({
        query: z.string().describe("A search query for finding relevant textbooks (course name, topic, or subtopic)"),
      }),
      execute: async ({ query }) => {
        lookupBudget.count += 1;
        if (lookupBudget.count > MAX_BOOK_SEARCHES) {
          return "BOOK_SEARCH_LIMIT_REACHED: no more searches. Use the books already collected and produce the final JSON now. Do NOT call lookupBook again.";
        }
        try {
          const queryVector = await embedOne(query);
          // KOHA-majority: campus-library holdings first, supplementary fill.
          // Pool stays small on purpose: 3 searches × 5 books ≈ 15 candidates
          // for a 15-entry list — selection stays 1:1 so the model never has to
          // blend a large pool (measured: big pools push flash models to
          // regenerate from memory instead of transcribing returned entries).
          // requireChunks: every candidate must have content in the vector
          // store, so each citation is topic-verifiable.
          const [kohaResults, allResults] = await Promise.all([
            findBooksByVectorSimilarity(queryVector, { limit: 5, sourceTag: "CSPC_LIBRARY", requireChunks: true }).catch(() => []),
            findBooksByVectorSimilarity(queryVector, { limit: 5, requireChunks: true }).catch(() => []),
          ]);
          const seen = new Set(kohaResults.map((r) => r.id));
          const merged = [...kohaResults, ...allResults.filter((r) => !seen.has(r.id))].slice(0, 5);
          const vecResults = merged.length > 0 ? merged : allResults;
          if (!vecResults || vecResults.length === 0) return "No textbooks found for this query.";
          const ids = vecResults.map((r) => r.id);
          const full = await prisma.book.findMany({
            where: { id: { in: ids } },
            include: { authors: true },
          });
          const orderMap = new Map(ids.map((id, i) => [id, i]));
          full.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
          const text = formatReferenceBooks(full);
          return lookupBudget.count >= MAX_BOOK_SEARCHES
            ? `${text}\ncan_search_again: false — you have enough results. Do NOT call lookupBook again. Produce the final JSON now.`
            : text;
        } catch (err) {
          return `Error searching books: ${err.message}`;
        }
      },
    });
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
    };
    const llmModel = getVercelModel({});
    const chunkedResult = await generateFullChunked({
      llmModel,
      basePromptArgs,
      structure,
      schemaOptions,
      tools,
      lookupBudget,
      contextSections,
      lockedFields: resolvedLockedFields,
      onProgress,
    });
    const finalResult = { mode, targetSection: undefined, suggestion: chunkedResult };
    // WHY: weight observability only — prompt states weights must sum to 100%; no regex retry.
    // WHY: prompt-only — weight consistency is prompt-driven; no post-hoc weight regex.
    // Cache and return early for chunked path
    const cacheKey = finalSuggestionKey({ syllabusId, mode, targetSection, includeKeys, currentContents, instruction, courseId, courseDescription, yearLevel, selectedPO, contextSections, settings: { academicYear: academicYearLabel, semester: semesterLabel, termWeeks } });
    setCachedFinalSuggestion(cacheKey, finalResult);
    return finalResult;
  }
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

  // WHY: prompt-only — only structural empty-row defects retry; all style/artifact/rubric/outline checks are prompt fences.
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
      for (const k of problemKeys) {
        if (retried[k] === undefined) continue;
        const improved =
          findPartialRowDefects({ [k]: retried[k] }, loops).length <=
            findPartialRowDefects({ [k]: result[k] }, loops).length;
        if (improved) result[k] = retried[k];
      }
      result = retried;
    } catch (retryErr) {
      console.warn("[ai.service] quality-retry failed; keeping first output:", retryErr?.message);
    }
    const leftover = findPartialRowDefects(result, loops);
    if (leftover.length > 0) console.warn("[ai.service] partial rows left as-is:", JSON.stringify(leftover));
  }
  stripAllEmptyRows(result, loops);

  try {
    onProgress?.({ steps: ["section"], done: ["section"], current: null, total: 1 });
  } catch (_) {}

  return {
    mode,
    targetSection: mode === "section" ? schemaOptions.targetSection : undefined,
    suggestion: mode === "section" ? pickSection(result, schemaOptions.targetSection) : result,
  };
}

async function generateOnce({ llmModel, systemPrompt, syllabusPrompt, zodSchema, structure, schemaOptions, tools, maxTokens = 16000, toolCollector, usageCollector, temperature = 0.2 }) {
  const hasTools = Object.keys(tools ?? {}).length > 0;
  const result = await generateText({
    model: hasTools ? getVercelModel({ extraBody: { thinking: { type: "disabled" } } }) : llmModel,
    system: systemPrompt,
    prompt: syllabusPrompt,
    ...(hasTools
      ? {
          tools,
          stopWhen: stepCountIs(12),
          // Hard enforcement behind the prompt guidance: once the model has
          // made MAX_BOOK_SEARCHES tool calls, revoke tools for all remaining
          // steps so it MUST produce text. The app-level counter in
          // lookupBook.execute is the backstop; this is the lock.
          prepareStep: async ({ steps }) => {
            const calls = (steps ?? []).flatMap((s) => s.toolCalls ?? []).length;
            return calls >= MAX_BOOK_SEARCHES ? { toolChoice: "none" } : {};
          },
        }
      : {}),
    // Transcription-accuracy tasks (references chunk copies Citation lines)
    // run greedy; creative chunks keep the default.
    temperature,
    maxTokens,
  });

  // Fail fast on provider rate-limit/error bodies (tiny non-JSON payloads) instead of
  // letting JSON.parse produce a misleading "AI returned invalid JSON". Also covers the
  // json_object+tools edge case where the model spends its budget on tool calls and ends
  // without emitting final content.
  const rawOutput = typeof result.text === "string" ? result.text : "";
  if (looksLikeProviderBusyText(rawOutput)) {
    const endedOnTools =
      !rawOutput.trim() &&
      Array.isArray(result.steps) &&
      result.steps.some((step) => (step.toolResults ?? []).length > 0 || (step.toolCalls ?? []).length > 0);
    if (endedOnTools) {
      // Deterministic agent-loop exhaustion, NOT provider busyness: retrying
      // the identical loop usually burns the same steps again. Fail fast with
      // the short non-busy retry budget instead of 4 long busy backoffs.
      const err = new AppError("Model used all tool steps without producing JSON content", 502);
      err.status = "AI_TOOL_BUDGET_EXHAUSTED";
      throw err;
    }
    throw new ProviderBusyError(
      `Provider returned busy/non-JSON payload (len=${rawOutput.trim().length})`,
    );
  }

  // Collect lookupBook outputs across all steps so reference rows can later be
  // verified against what the model actually saw.
  if (typeof toolCollector?.push === "function") {
    for (const step of result.steps ?? []) {
      for (const tr of step.toolResults ?? []) {
        const out = tr.output ?? tr.result ?? tr;
        toolCollector.push(typeof out === "string" ? out : JSON.stringify(out));
      }
    }
  }
  if (Array.isArray(usageCollector) && result.usage) usageCollector.push(result.usage);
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
  contextSections,
  settings,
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
    contextSections: contextSections ?? null,
    // Academic settings shape the generated output (semester header, week
    // ranges); changing them must not serve stale cached suggestions.
    settings: {
      academicYear: settings?.academicYear ?? null,
      semester: settings?.semester ?? null,
      termWeeks: settings?.termWeeks ?? null,
    },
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
// Structured diagnostic for any parse/validation failure — always explains WHY on the
// console without dumping large payloads (head capped at 120 chars, total line < 200).
function logBadPayload(rawText, status = "unknown") {
  const raw = typeof rawText === "string" ? rawText : "";
  const head = raw
    .slice(0, 120)
    .replace(/\\/g, "\\\\")
    .replace(/[\r\n\t"]/g, (c) => ({ "\r": "\\r", "\n": "\\n", "\t": "\\t", '"': '\\"' })[c]);
  console.warn(`[ai.service] LLM bad payload: len=${raw.length} status=${status} head=${head}`);
}

function parseAndValidate(rawText, zodSchema, structure, schemaOptions) {
  let cleanText = (rawText || "").trim();
  cleanText = cleanText.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();

  if ((cleanText.startsWith("\"{\"") || cleanText.startsWith("\"{[")) && cleanText.endsWith("}\"")) {
    try {
      cleanText = JSON.parse(cleanText);
    } catch (_) {}
  }

  const firstBrace = cleanText.indexOf("{");
  const lastBrace = cleanText.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1) {
    cleanText = cleanText.substring(firstBrace, lastBrace + 1);
  }

  let parsed;
  try {
    parsed = JSON.parse(cleanText);
  } catch (parseError) {
    try {
      const sanitized = cleanText.replace(/[\u0000-\u001F]+/g, (match) => {
        if (match === "\n") return "\\n";
        if (match === "\r") return "\\r";
        if (match === "\t") return "\\t";
        return "";
      });
      parsed = JSON.parse(sanitized);
    } catch (retryParseErr) {
      logBadPayload(rawText);
      const err = new AppError("AI returned invalid JSON", 502);
      err.status = "AI_INVALID_JSON";
      throw err;
    }
  }

  try {
    const coerced = coerceAiStringsFromStructure(parsed, structure, schemaOptions);
    const validated = zodSchema.parse(coerced);
    // Server-side lock guarantee: strip any key snapshotted in
    // template.lockedFields regardless of per-entry flag drift or client
    // behavior (defense in depth on top of schema-level exclusion).
    // Partially locked loops keep their generated unlocked fields, so only
    // fully locked loop names and non-loop (scalar) keys are stripped here.
    const lockedKeys = new Set(Object.keys(schemaOptions.lockedFields ?? {}));
    for (const loop of structure?.loops ?? []) {
      if (!isLoopFullyLocked(loop, lockedKeys)) lockedKeys.delete(loop.name);
    }
    for (const key of lockedKeys) {
      delete validated[key];
    }
    return validated;
  } catch (error) {
    if (error instanceof z.ZodError) {
      // Graceful fallback for pinned row count mismatches: truncate/pad arrays that violate
      // minItems/maxItems (model over/under-production) without failing the whole job.
      // Expected counts come from deriveCreationAnchors (outcome-anchor > existing-contents > rowSpan).
      try {
        const coercedForFix = coerceAiStringsFromStructure(parsed, structure, schemaOptions);
        let fixedAny = false;
        let hasNonSizeIssue = false;
        for (const issue of error.issues) {
          const path = Array.isArray(issue.path) ? issue.path : [];
          // Only top-level loop array size issues are gracefully handled
          if (path.length !== 1 || typeof path[0] !== "string") {
            hasNonSizeIssue = true;
            continue;
          }
          const loopName = String(path[0]);
          const loop = (structure?.loops ?? []).find((l) => l?.name === loopName);
          if (!loop) {
            hasNonSizeIssue = true;
            continue;
          }
          const val = coercedForFix[loopName];
          if (!Array.isArray(val)) {
            hasNonSizeIssue = true;
            continue;
          }
          const isArraySizeCode = issue.code === "too_big" || issue.code === "too_small";
          const isArraySizeMsg = /expected array|too big|too small|array must contain/i.test(String(issue.message ?? ""));
          if (!isArraySizeCode && !isArraySizeMsg) {
            hasNonSizeIssue = true;
            continue;
          }
          const { minItems, maxItems } = getLoopArrayBounds(loop, schemaOptions);
          const n = val.length;
          if (n >= minItems && n <= maxItems) continue; // already within bounds (should not happen)
          if (n > maxItems) {
            coercedForFix[loopName] = val.slice(0, maxItems);
            console.warn(`[ai.service] truncated ${loopName} from ${n} to ${maxItems}`);
            fixedAny = true;
          } else if (n < minItems) {
            const needed = minItems - n;
            // Clone last row template for padding; if empty, build empty row from loop fields
            const lastRow = n > 0 ? val[n - 1] : null;
            let templateRow;
            if (lastRow && typeof lastRow === "object" && !Array.isArray(lastRow)) {
              templateRow = { ...lastRow };
            } else {
              const fieldNames = (loop.fields ?? []).map((f) => (typeof f === "string" ? f : f?.name)).filter(Boolean);
              templateRow = Object.fromEntries(fieldNames.map((fn) => [fn, ""]));
              // Ensure string coercion for any missing fields
              const coercedFields = coerceAiStringsFromStructure({ [loopName]: [templateRow] }, structure, schemaOptions)[loopName];
              if (Array.isArray(coercedFields) && coercedFields[0]) templateRow = coercedFields[0];
            }
            const padded = [...val];
            for (let i = 0; i < needed; i += 1) padded.push({ ...templateRow });
            coercedForFix[loopName] = padded;
            console.warn(`[ai.service] padded ${loopName} from ${n} to ${minItems}`);
            fixedAny = true;
          }
        }
        if (fixedAny) {
          const revalidated = zodSchema.parse(coercedForFix);
          const lockedKeys = new Set(Object.keys(schemaOptions.lockedFields ?? {}));
          for (const loop of structure?.loops ?? []) {
            if (!isLoopFullyLocked(loop, lockedKeys)) lockedKeys.delete(loop.name);
          }
          for (const key of lockedKeys) {
            delete revalidated[key];
          }
          return revalidated;
        }
        // No fixes applied and/or non-size errors present — fall through to hard fail
        if (hasNonSizeIssue || !fixedAny) {
          // Intentional fallthrough to log + throw below
        }
      } catch (fixErr) {
        // If fix attempt itself throws a ZodError, we have not fully recovered — report it
        if (fixErr instanceof z.ZodError) {
          logBadPayload(rawText);
          throw new AppError(
            `AI output failed validation: ${fixErr.issues
              .map((issue) => [issue.path.length ? issue.path.join(".") : null, issue.message].filter(Boolean).join(" — "))
              .join("; ")}`,
            502,
          );
        }
        // Other fix errors are ignored — fall through to original error
      }
      logBadPayload(rawText);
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
    select: { title: true, courseCode: true },
  });
}

async function getCourseContext({ courseId, courseDescription, yearLevel, selectedPO }) {
  const course = await doesCourseExist(courseId);

  const template = await prisma.template.findFirst({
    where: { status: "active" },
    select: { structure: true, lockedFields: true },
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
      contents: true,
      courseId: true,
      curriculumId: true,
      courses: { select: { title: true, courseCode: true } },
      template: { select: { structure: true, lockedFields: true } },
    },
  });

  if (!syllabus) {
    throw new AppError("Syllabus not found", 404);
  }

  let courseDescription = "";
  let programs = [];

  if (syllabus.courseId) {
    const [contentDescription] = await prisma.$queryRaw(
      Prisma.sql`
        SELECT
          contents->>'description' AS "description",
          contents->>'courseDescription' AS "courseDescription",
          contents->>'course_description' AS "course_description",
          contents->>'overview' AS "overview",
          contents->>'courseoverview' AS "courseoverview"
        FROM syllabus
        WHERE id = ${syllabusId}
      `,
    );

    courseDescription = [
      contentDescription?.description,
      contentDescription?.courseDescription,
      contentDescription?.course_description,
      contentDescription?.overview,
      contentDescription?.courseoverview,
    ].find((value) => typeof value === "string" && value.trim().length > 0) ?? "";
  }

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

    if (!courseDescription) {
      courseDescription = curriculumCourse?.courseDescription ?? "";
    }
    programs = curriculumCourse?.curriculum?.program ? [curriculumCourse.curriculum.program] : [];
  }

  return {
    course: syllabus.courses,
    template: syllabus.template,
    yearLevel: syllabus.yearLevel,
    programs,
    contents: syllabus.contents,
    effectiveCourseDescription: courseDescription,
    effectiveSelectedPO: syllabus.selectedProgramOutcomes,
  };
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
  // Settings affect generated content (semester/AY header, week ranges), so
  // they must be part of the cache key. Fetched once per request.
  let settings = null;
  try {
    settings = await require("../settings/settings.service").get();
  } catch (_) {}
  const cacheKey = finalSuggestionKey({ ...params, settings });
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
      setCachedFinalSuggestion(cacheKey, result);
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
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
  throw lastErr;
}

module.exports = {
  generateSyllabusSuggestion,
};
