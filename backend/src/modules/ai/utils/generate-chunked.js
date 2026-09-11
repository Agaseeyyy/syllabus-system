"use strict";

// Two-tier DAG engine for full-draft generation. Chunk key sets are
// disjoint by construction, so post-hoc merges are order-independent:
//  - tier 1: metadata ∥ outcomes (outcomes builds from static course
//    inputs, never from metadata's generated output — titles/codes echo
//    the same static inputs);
//  - tier 2: learning_plan ∥ assessment (both need tier 1, not each other;
//    weeks/midterm/care-week facts are deterministic term settings present
//    in every chunk system prompt, and CO references come from tier 1);
//  - references run last, sequential, AFTER the learning plan exists —
//    its citations are seeded from and validated against the actual topics.
// A TTFB timeout on a parallel attempt flips parallelStrike: the provider
// queues concurrent calls (measured on free relays), so every remaining
// tier degrades to sequential for the rest of the job.

const { getSystemPrompt, getSyllabusPrompt, getRevisionPrompt, pickFormulaHostKey, hasFormulaSignalKeys } = require("./prompts");
const { generateChunkWithRetry } = require("./llm-call");
const { CHUNK_NAMES, estimateTokensForChunk, classifyKeysToChunks, deriveTopicQueries, collectPlanTopics } = require("./chunk-planner");
const { activeLoopsFor, findPartialRowDefects, buildQualityFeedback } = require("./output-quality");
const { buildZodSchema, buildJsonShapeGuide, editableVariableNames, editableLoops, lockedFieldNames } = require("../../templates");
const { setTtfbTimeoutOverride } = require("../../../shared/lib/llm-client");
const { AppError } = require("../../../shared/utils/AppError");
const {
  MAX_BOOK_SEARCHES,
  createLookupBookTool,
  verifyReferencesCoverage,
  repairReferencesFromCatalog,
  parseCatalogEntries,
  anchoredTopicTexts,
  isFreeOfInstructionBleed,
} = require("../references");
const { alignPlanReferencesToCitedBooks } = require("../references/plan-reference-alignment");
const { humanizeReferenceEntries } = require("../references/reference-humanizer");

// Parallel attempts get a shorter TTFB deadline than solo calls: they exist
// to save wall-clock time, and a sibling-hang means the relay queues
// concurrent requests — degrade instead of waiting.
const PARALLEL_TTFB_MS = Number(process.env.AI_PARALLEL_TTFB_MS) || 60000;

// Token clamps per chunk: enough room for big rubric tables, bounded enough
// to keep provider latency sane.
const MIN_CHUNK_TOKENS = 4000;
const MAX_CHUNK_TOKENS = 16000;

// Scope the book-lookup tool to chunks that actually carry reference-like
// keys. The shared system prompt otherwise orders "multiple subtopic
// searches" on every chunk, and a slow provider burns minutes in the tool
// loop (up to 15 steps) before emitting JSON — or emits chatter instead.
function chunkNeedsToolsFor(chunk, entryByName, tools) {
  if (Object.keys(tools ?? {}).length === 0) return false;
  return chunk.keys.some((key) => {
    const entry = entryByName.get(key);
    // Binding first: a revised template's semantic binding is authoritative;
    // the name/label regex remains the fallback for templates without one.
    if (entry?.binding === "references") return true;
    return /reference|resource/i.test(`${key} ${entry?.label ?? ""}`);
  });
}

// Selective reasoning: outcomes carries the enforceable rules (CI style,
// CO-PO alignment) where thinking measurably helps the model weigh
// instruction-vs-rule conflicts (the Prelim case followed the rule with
// thinking on after failing twice off). The bulk creative chunks
// (learning_plan, assessment) showed no quality gain for their 5x token
// cost, and references is transcription — selection over generation beats
// reasoning there by design. Metadata is NOT in the set: the chunk planner
// drops AI-disabled scalars before classification, so on current templates
// the metadata chunk typically doesn't exist; when one does exist (a
// template with AI-enabled scalars), it is fill-in-from-context work that
// showed no rule-following gain. Override with AI_THINKING_CHUNKS (comma-
// separated chunk names, e.g. "outcomes"; "none" disables).
const DEFAULT_THINKING_CHUNKS = [CHUNK_NAMES.OUTCOMES];
function resolveThinkingChunks() {
  const raw = process.env.AI_THINKING_CHUNKS;
  if (!raw) return new Set(DEFAULT_THINKING_CHUNKS);
  if (raw.trim().toLowerCase() === "none") return new Set();
  return new Set(raw.split(",").map((name) => name.trim()).filter(Boolean));
}
function chunkUsesThinking(chunk, thinkingChunks) {
  return thinkingChunks.has(chunk.name);
}

/**
 * Generate a full draft chunk by chunk with the tier DAG above.
 * @param {object} options
 * @param {object} options.llmModel - ai-sdk model
 * @param {object} options.basePromptArgs - prompt args shared by all chunks
 * @param {object} options.structure - template structure
 * @param {object} options.schemaOptions - schema build options
 * @param {object} options.tools - ai-sdk tools (lookupBook when references exist)
 * @param {{count: number}} options.lookupBudget - shared tool-call budget, reset per chunk
 * @param {object} options.contextSections - static context sections
 * @param {object} options.lockedFields - resolved locked fields
 * @param {Function} [options.onProgress] - progress callback ({steps, done, current, total})
 * @param {Function} [options.onEvent] - pipeline decision callback (type, message)
 * @param {Function} [options.onPartial] - final-on-delivery sections callback (merged so far) for early user review
 * @returns {Promise<object>} merged suggestion object
 */
async function generateFullChunked({ llmModel, basePromptArgs, structure, schemaOptions, tools, lookupBudget, lookupSubject = null, contextSections, lockedFields, onProgress, onEvent = null, onPartial = null }) {
  // Pipeline decision events → job history → AI panel. Fires-and-forgets:
  // event logging must never break generation.
  const emitEvent = (type, message) => {
    try {
      onEvent?.(type, message);
    } catch (_) {}
  };
  // sectionOrder holds the real content keys (variable/loop names) when the
  // template is classification-enriched; fallback to variables and loops.
  const fallbackKeys = [
    ...(structure?.variables || []).map((v) => v.name),
    ...(structure?.loops || []).map((l) => l.name),
  ];
  // Template AI toggles are authoritative: aiConfig.enabled=false and
  // lockedFields-snapshotted keys are course-bound or user-owned. The
  // per-chunk schema already strips them, so planning them only burns a
  // full LLM call on output that gets thrown away (measured: the metadata
  // chunk — 16 disabled scalars with the 4× thinking budget — was the
  // pipeline's longest chunk whose output merged to nothing).
  const lockedNames = lockedFieldNames({ lockedFields });
  const aiEligibleKeys = new Set([
    ...editableVariableNames(structure, lockedNames),
    ...editableLoops(structure, lockedNames).map((loop) => loop.name),
  ]);
  const allKeys = (
    Array.isArray(structure?.sectionOrder) && structure.sectionOrder.length > 0
      ? structure.sectionOrder
      : fallbackKeys
  ).filter((key) => aiEligibleKeys.has(key));
  if (allKeys.length === 0) {
    throw new AppError("This template has no AI-enabled sections to generate.", 400);
  }
  const chunks = classifyKeysToChunks(allKeys, structure);
  let accumulatedContext = { ...contextSections };
  let mergedResult = {};
  const loops = activeLoopsFor(structure, { ...schemaOptions, mode: "full" });
  const warnState = { warnedNoFormulaHost: false };
  const stepNames = chunks.map((chunk) => chunk.name);
  const doneSet = new Set();
  const emitProgress = () => {
    try {
      const current = stepNames.find((name) => !doneSet.has(name)) ?? null;
      onProgress?.({ steps: stepNames, done: stepNames.filter((name) => doneSet.has(name)), current, total: chunks.length });
    } catch (_) {}
  };
  const toolTextsByChunk = {};
    const entryByName = new Map(
    [...(structure?.variables ?? []), ...(structure?.loops ?? [])].map((entry) => [entry?.name, entry]),
  );

  // One chunk end-to-end: prompts → generate → quality review → strip.
  // Reads only its tier snapshot (tierContext) plus append-only shared state
  // (toolTexts pushes, warnState flag); merging happens in the caller so
  // parallel tiers stay race-free.
  const runChunk = async (chunk, tierContext, { parallel = false, seedTopics = null, verifyTopics = null, subjectTopicLines = null } = {}) => {
    const chunkTokens = estimateTokensForChunk(chunk.keys, structure);
    const chunkStartedAt = Date.now();
    // Per-chunk collector: parallel chunks sharing one array made the
    // "book lookups used" log cross-attribute between siblings (metadata's
    // 3 lookups appeared on outcomes). Sequential jobs still accumulate
    // cross-chunk book context via the merged result, not this log.
    const chunkToolTexts = [];
    toolTextsByChunk[chunk.name] = chunkToolTexts;
    const chunkUsage = [];
    if (lookupBudget) lookupBudget.count = 0;

    const formulaHostKey = pickFormulaHostKey({ structure, includeKeys: chunk.keys, lockedFields });
    if (!formulaHostKey && !warnState.warnedNoFormulaHost) {
      warnState.warnedNoFormulaHost = true;
      if (hasFormulaSignalKeys(structure)) {
        console.warn("[ai/generate-chunked] grade formula: no unlocked host key in scope for any chunk — skipping formula placement");
      }
    }
    const promptArgs = { ...basePromptArgs, includeKeys: chunk.keys, contextSections: tierContext, structure, formulaHostKey, lockedFields };
    // References chunk: seed the mandatory catalog queries with the actual
    // learning-plan topics (content_area of the generated weekly rows).
    if (seedTopics && chunk.name === CHUNK_NAMES.REFERENCES) {
      promptArgs.mandatoryBookQueries = seedTopics;
    }
    const buildChunkPrompt = (extraFeedback) => {
      const base = basePromptArgs.isRevision ? getRevisionPrompt(promptArgs) : getSyllabusPrompt(promptArgs);
      return extraFeedback ? base + extraFeedback : base;
    };
    const syllabusPrompt = buildChunkPrompt(false);
    // Segment-mode schema keeps loop row counts stable — full-mode empty
    // shells break rendering.
    const chunkSchemaOptions = { ...schemaOptions, mode: "segment", includeKeys: chunk.keys, targetSection: undefined };
    const chunkZodSchema = buildZodSchema(structure, chunkSchemaOptions);
    const needsTools = chunkNeedsToolsFor(chunk, entryByName, tools);
    const chunkSystemPrompt = getSystemPrompt({
      mock_curriculum: basePromptArgs.mock_curriculum,
      currentYear: new Date().getFullYear(),
      selectedPO: basePromptArgs.selectedPO,
      jsonShapeGuide: buildJsonShapeGuide(structure, chunkSchemaOptions),
      structure,
      useToolLookup: needsTools,
      lockedFields,
      courseTitle: basePromptArgs.courseTitle,
      courseCode: basePromptArgs.courseCode,
      courseDescription: basePromptArgs.courseDescription,
    });
    const chunkTools = needsTools
      ? (subjectTopicLines && lookupSubject && tools.lookupBook
          // References chunk: rebuild the tool with the actual weekly topics
          // (the plan chunk has merged by now) as extra subject-gate lines —
          // max-over-lines similarity is what separates on-course subtopics
          // from off-course queries cleanly (measured 0.50 vs 0.25).
          ? { ...tools, lookupBook: createLookupBookTool(lookupBudget, { ...lookupSubject, topicLines: subjectTopicLines }) }
          : tools)
      : {};
    // References chunk is a transcription task (copy Citation lines verbatim)
    // — greedy decoding; everything else keeps the creative default.
    const chunkTemperature = chunk.name === CHUNK_NAMES.REFERENCES ? 0 : 0.2;
    const chunkMaxTokens = Math.min(Math.max(chunkTokens, MIN_CHUNK_TOKENS), MAX_CHUNK_TOKENS);
    // Selective reasoning: only the rule-carrying chunks think (see
    // resolveThinkingChunks) — the budget scaling follows the flag inside
    // generateOnce.
    const chunkUseThinking = chunkUsesThinking(chunk, thinkingChunks);
    let result = await generateChunkWithRetry({
      llmModel,
      systemPrompt: chunkSystemPrompt,
      syllabusPrompt,
      zodSchema: chunkZodSchema,
      structure,
      schemaOptions: chunkSchemaOptions,
      tools: chunkTools,
      maxTokens: chunkMaxTokens,
      toolCollector: chunkToolTexts,
      usageCollector: chunkUsage,
      temperature: chunkTemperature,
      useThinking: chunkUseThinking,
      // Strike only applies to parallel attempts: a TTFB timeout with a
      // sibling in flight means the relay queues concurrent calls. Solo
      // timeouts are ordinary provider slowness and retry normally.
      parallelStrike: parallel ? parallelStrike : null,
    });

    // Output review: reject chunks whose loop rows are all-empty shells or
    // mostly-empty ("partial") rows; retry once with explicit feedback naming
    // the defective loops/rows, then strip all-empty rows as a last resort.
    const isAllEmptyRow = (row) => Object.values(row ?? {}).every((v) => typeof v !== "string" || v.trim() === "");
    const hasEmptyRows = (value) => Array.isArray(value) && value.length > 0 && value.some((row) => isAllEmptyRow(row));
    const stripAllEmptyRowsFrom = (obj) => {
      for (const key of chunk.keys) {
        if (Array.isArray(obj[key])) obj[key] = obj[key].filter((row) => !isAllEmptyRow(row));
      }
    };
    const defectsIn = (obj) =>
      findPartialRowDefects(Object.fromEntries(chunk.keys.filter((key) => key in obj).map((key) => [key, obj[key]])), loops)
        .concat(chunk.keys.flatMap((key) => (hasEmptyRows(obj[key]) ? [{ key, rowIndex: -1 }] : [])));
    let defects = defectsIn(result);
    // References chunk only: grounded-citation checks. Zero lookups means the
    // model wrote references from memory (measured live on a tolerant
    // provider); topic coverage + KOHA share are verified against the vector DB.
    let refFeedback = "";
    if (chunk.name === CHUNK_NAMES.REFERENCES) {
      // verifyTopics: ALL plan topics — coverage verification is our own
      // vector search, so checking every topic costs milliseconds and the
      // 3-topic sample let most gaps through (measured: 7 of 11 topics
      // uncovered in a passing run). seedTopics stays the small sample the
      // model must search during generation.
      refFeedback = await verifyReferencesCoverage(chunk, result, {
        seedTopics: verifyTopics ?? seedTopics,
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
          maxTokens: chunkMaxTokens,
          toolCollector: chunkToolTexts,
          usageCollector: chunkUsage,
          temperature: chunkTemperature,
          useThinking: chunkUseThinking,
          parallelStrike: parallel ? parallelStrike : null,
        });
        for (const key of chunk.keys) {
          if (
            result[key] !== undefined &&
            retryResult[key] !== undefined &&
            defectsIn({ [key]: retryResult[key] }).length < defectsIn({ [key]: result[key] }).length
          ) {
            result[key] = retryResult[key];
          }
        }
        // Retry may have fixed grounding defects the row checks can't see —
        // accept its reference text wholesale when the first pass was flagged,
        // then deterministically repair: keep grounded lines, replace the
        // rest with verified catalog books (the lockedFields principle —
        // real data wins over model memory when the provider won't obey
        // citation rules).
        if (refFeedback) {
          for (const key of chunk.keys) {
            if (retryResult[key] !== undefined) result[key] = retryResult[key];
          }
          // postCheck + uncoveredTopics: the final check reports gaps, and
          // hands the repair the uncovered topic list so its restore pool is
          // topic-driven (content-matched books) instead of trusting whatever
          // the model's queries happened to fetch.
          let uncoveredTopicsAfterRetry = [];
          const postCheck = await verifyReferencesCoverage(chunk, result, {
            seedTopics: verifyTopics ?? seedTopics,
            toolTexts: chunkToolTexts,
            final: true,
            onUncoveredTopics: (topics) => { uncoveredTopicsAfterRetry = topics; },
          });
          if (postCheck) {
            console.warn(`[ai/generate-chunked] references grounding gaps remain: ${String(postCheck).slice(0, 300)}`);
            emitEvent("grounding_gap", `Some references did not match library catalog entries after review: ${String(postCheck).slice(0, 200)}`);
            const repaired = await repairReferencesFromCatalog(
              chunk,
              result,
              chunkToolTexts,
              uncoveredTopicsAfterRetry,
              verifyTopics ?? seedTopics,
              {
                title: basePromptArgs.courseTitle ?? null,
                code: basePromptArgs.courseCode ?? null,
                description: basePromptArgs.courseDescription ?? null,
              },
              entryByName,
            );
            if (repaired) {
              if (repaired.cleared) {
                for (const key of chunk.keys) {
                  if (typeof result[key] === "string") result[key] = "";
                }
                emitEvent("grounding_gap", "No relevant library catalog books were found. The references list is empty.");
                console.warn(`[ai/generate-chunked] references cleared: nothing on-topic was verifiable after repair`);
              } else {
                console.warn(`[ai/generate-chunked] references repaired from catalog: kept ${repaired.kept} grounded lines, restored ${repaired.restored} catalog entries (topic-driven: ${uncoveredTopicsAfterRetry.length} topics)`);
                emitEvent("repaired", `Restored ${repaired.restored} verified library catalog entries into the references list.`);
              }
            }
          }
        }
      } catch (retryErr) {
        console.warn("[ai/generate-chunked] partial-row retry failed; keeping first output:", retryErr?.message);
      }
    }
    // Seam-down honesty backstop: a references chunk whose lookupBook calls
    // delivered zero parseable catalog entries (tool absent, outage, errors,
    // empty results) cannot have any verifiable citation — memory-written
    // references are the measured fabrication surface under fault. Fail
    // closed: ship an honest empty section instead of fabricated citations.
    if (chunk.name === CHUNK_NAMES.REFERENCES && parseCatalogEntries(chunkToolTexts).length === 0) {
      for (const key of chunk.keys) {
        // Variables carrying template example content hold institutional
        // entries (websites, organizations, tools) copied verbatim from the
        // template. They are not catalog citations; an outage must not wipe
        // them.
        const entry = entryByName.get(key);
        if (typeof entry?.exampleContent === "string" && entry.exampleContent.trim().length >= 40) continue;
        const value = result[key];
        const hasContent =
          typeof value === "string" ? value.trim().length > 0 : Array.isArray(value) && value.length > 0;
        if (!hasContent) continue;
        console.warn(`[ai/generate-chunked] catalog delivered 0 entries across ${chunkToolTexts.length} lookupBook results; clearing unverifiable references (${key})`);
        emitEvent("grounding_gap", "Library catalog search was unavailable. The references list was left empty to prevent unverified entries.");
        result[key] = typeof value === "string" ? "" : [];
      }
    }
    stripAllEmptyRowsFrom(result);
    const remainingDefects = defectsIn(result).filter((d) => d.rowIndex >= 0);
    if (remainingDefects.length > 0) {
      console.warn("[ai/generate-chunked] partial rows left as-is:", JSON.stringify(remainingDefects));
    }

    console.warn(
      `[ai/generate-chunked] chunk ${chunk.name} (${chunk.keys.length} keys, cap ${chunkMaxTokens}tok) done in ${((Date.now() - chunkStartedAt) / 1000).toFixed(1)}s, book lookups used: ${chunkToolTexts.length}, tokens in/out: ${chunkUsage.map((u) => `${u?.inputTokens ?? "?"}→${u?.outputTokens ?? "?"}`).join("+") || "n/a"}`,
    );
    emitEvent(
      "chunk_done",
      `Generated "${chunk.name}" in ${((Date.now() - chunkStartedAt) / 1000).toFixed(0)}s${chunkToolTexts.length > 0 ? ` (${chunkToolTexts.length} library lookups)` : ""}.`,
    );
    return result;
  };

  // Keys final on chunk delivery: these sections are not touched by the
  // post-processing pass (plan alignment, grading dedupe, citation
  // humanizing), so they can be reviewed by the user the moment their chunk
  // merges. Everything else lands with the final result.
  const FINAL_ON_DELIVERY_CHUNKS = new Set([CHUNK_NAMES.METADATA, CHUNK_NAMES.OUTCOMES]);

  const mergeChunk = (chunk, result) => {
    mergedResult = { ...mergedResult, ...result };
    accumulatedContext = { ...accumulatedContext, ...result };
    doneSet.add(chunk.name);
    emitProgress();
    // Partial delivery: ship finished, final-on-delivery sections so users
    // can start reviewing while the grounded half (plan + references)
    // still generates. Fire-and-forget.
    if (FINAL_ON_DELIVERY_CHUNKS.has(chunk.name) && onPartial) {
      try {
        onPartial({ ...mergedResult });
      } catch (_) {}
    }
  };

  // Shared degrade signal: flipped when a chunk times out on TTFB while a
  // sibling request is in flight. Once set, every remaining tier runs
  // sequentially for the rest of this job.
  const parallelStrike = { hit: false };
  const thinkingChunks = resolveThinkingChunks();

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
      // sequential reruns below (degraded chunks deserve the full window).
      setTtfbTimeoutOverride(null);
      const okPairs = [];
      const failedChunks = [];
      for (const [chunk, chunkResult] of pairs) {
        if (chunkResult instanceof Error) failedChunks.push(chunk);
        else okPairs.push([chunk, chunkResult]);
      }
      // Merge successes first so sequential reruns see their context.
      for (const [chunk, chunkResult] of okPairs) mergeChunk(chunk, chunkResult);
      if (failedChunks.length > 0) {
        if (parallelStrike.hit) {
          console.warn(`[ai/generate-chunked] parallel tier degraded to sequential (${failedChunks.map((c) => c.name).join(", ")} failed on concurrent TTFB timeout)`);
          emitEvent("degraded", "The provider responded slowly to concurrent requests. Switched to sequential generation for reliability.");
        }
        for (const chunk of failedChunks) {
          mergeChunk(chunk, await runChunk(chunk, accumulatedContext));
        }
      }
    } finally {
      setTtfbTimeoutOverride(null);
    }
  };

  // References are excluded from both tiers: they run once, last, seeded
  // with the actual weekly topics (below). Slicing them into tier2 made
  // every full draft generate references twice — an unseeded pass racing
  // the plan, then the seeded pass (measured: two "references" chunk_done
  // events per run, ~70-250s each).
  const nonReferenceChunks = chunks.filter((chunk) => chunk.name !== CHUNK_NAMES.REFERENCES);
  const tier2Start = nonReferenceChunks.findIndex(
    (chunk) => chunk.name === CHUNK_NAMES.LEARNING_PLAN || chunk.name === CHUNK_NAMES.ASSESSMENT,
  );
  const tier1 = tier2Start === -1 ? nonReferenceChunks : nonReferenceChunks.slice(0, tier2Start);
  const tier2 = tier2Start === -1 ? [] : nonReferenceChunks.slice(tier2Start);
  emitProgress();
  // Tier 1 runs in parallel only for the known-independent pair. Anything
  // else stays sequential, as does any tier with two tool-carrying chunks
  // (the shared lookup budget cannot race).
  const isTier1Parallel =
    tier1.length === 2 &&
    tier1[0].name === CHUNK_NAMES.METADATA &&
    tier1[1].name === CHUNK_NAMES.OUTCOMES &&
    tier1.filter((chunk) => chunkNeedsToolsFor(chunk, entryByName, tools)).length < 2;
  if (isTier1Parallel) {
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
    if (tier2.filter((chunk) => chunkNeedsToolsFor(chunk, entryByName, tools)).length > 1 || parallelStrike.hit) {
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
  const referencesChunk = chunks.find((chunk) => chunk.name === CHUNK_NAMES.REFERENCES);
  if (referencesChunk) {
    const allPlanTopics = collectPlanTopics(accumulatedContext);
    // Anchor reference topics to the course before using them for seed queries,
    // coverage verification, gate lines, and the repair pool.
    // Plan topics are model-generated drafts.
    // An off-course or fabricated week must not become citation authority.
    const anchorSubject = {
      title: basePromptArgs.courseTitle ?? null,
      code: basePromptArgs.courseCode ?? null,
      description: basePromptArgs.courseDescription ?? null,
    };
    const anchoredTexts = await anchoredTopicTexts(
      (allPlanTopics ?? [])
        .filter((t) => typeof t?.text === "string" && t.text.trim() && !/care|orientation|final exam|integration|consultation/i.test(t.text))
        .map((t) => t.text),
      anchorSubject,
    );
    const anchoredTopics = anchoredTexts.map((text) => ({ text, rowType: null }));
    mergeChunk(
      referencesChunk,
      await runChunk(referencesChunk, accumulatedContext, {
        seedTopics: anchoredTexts.length > 0 ? anchoredTexts : deriveTopicQueries(accumulatedContext),
        verifyTopics: anchoredTopics,
        // Academic plan topics as gate lines for the subject gate (the
        // institutional rows are filtered out — they are not book topics).
        subjectTopicLines: anchoredTexts,
      }),
    );
    // Post-alignment: the plan chunk ran before the verified reference list
    // existed, so its per-week references cells cite memory (measured:
    // "Kurose and Ross 2021" for a list carrying no such book). Rewrite
    // each week's cell to the best-matching CITED book — deterministic, no
    // extra LLM calls.
    // Pick the plan-alignment source: a plain-text references entry, NOT an
    // example-carrying variable. The categorized references section is HTML
    // (one line); aligning per-week cells against it copied the whole HTML
    // block into every plan row (measured: 6 rows carried the identical
    // 479-char section).
    const referencesTextKey = referencesChunk.keys.find((key) => {
      if (typeof mergedResult[key] !== "string") return false;
      const entry = entryByName.get(key);
      const hasTemplateExample = typeof entry?.exampleContent === "string" && entry.exampleContent.trim().length >= 40;
      return !hasTemplateExample && !/<h[1-6]|<li/i.test(mergedResult[key]);
    }) ?? referencesChunk.keys.find((key) => typeof mergedResult[key] === "string" && !/<h[1-6]|<li/i.test(mergedResult[key]));
    // Locate the plan loop by row SHAPE (content_area + references cells) —
    // a key-name regex alone matched course_outline_weeks first, whose rows
    // have no references cells, so the alignment silently did nothing.
    const planLoopKey = Object.keys(mergedResult).find(
      (key) =>
        Array.isArray(mergedResult[key]) &&
        mergedResult[key].length > 0 &&
        mergedResult[key].every((row) => row && typeof row === "object") &&
        /outline|learning_plan|schedule|week/i.test(key) &&
        mergedResult[key].some(
          (row) =>
            (typeof row?.content_area === "string" || typeof row?.topic === "string") &&
            ("references" in row || "resources_materials" in row),
        ),
    );
    if (referencesTextKey && planLoopKey) {
      const alignment = await alignPlanReferencesToCitedBooks(
        mergedResult[planLoopKey],
        mergedResult[referencesTextKey],
      );
      if (alignment) {
        console.warn(
          `[ai/generate-chunked] plan references aligned to cited books: ${alignment.aligned} aligned, ${alignment.kept} kept as-is (no cited match ≥${0.3})`,
        );
        emitEvent("aligned", `Matched ${alignment.aligned} weekly topics to books from the verified reference list.`);
        if (alignment.unmatched.length > 0) {
          console.warn(`[ai/generate-chunked] plan weeks with no cited-book match: ${alignment.unmatched.join("; ").slice(0, 300)}`);
        }
      }
    } else if (planLoopKey && referencesChunk) {
      // No plain-text reference source (the only reference-like key is the
      // categorized HTML variable). Align plan rows against the catalog
      // books the references chunk actually returned: build the source from
      // the chunk's own toolTexts Citation lines.
      const citationText = (toolTextsByChunk[CHUNK_NAMES.REFERENCES] ?? [])
        .map((t) => t.match(/Citation: ([^|]+)/)?.[1]?.trim())
        .filter(Boolean)
        .join("\n");
      if (citationText) {
        const alignment = await alignPlanReferencesToCitedBooks(
          mergedResult[planLoopKey],
          citationText,
        );
        if (alignment) {
          console.warn(
            `[ai/generate-chunked] plan references aligned to cited books (from catalog): ${alignment.aligned} aligned, ${alignment.kept} kept as-is`,
          );
          if (alignment.unmatched.length > 0) {
            console.warn(`[ai/generate-chunked] plan weeks with no cited-book match: ${alignment.unmatched.join("; ").slice(0, 300)}`);
          }
        }
      }
    } else if (referencesTextKey) {
      // LOUD fallback: the plan-loop resolver found nothing (a revised
      // template can rename loops or change cell fields). Silent skip is
      // the enemy — degrade visibly: references stay catalog-verified but
      // weekly-topic alignment did not run.
      console.warn(
        `[ai/generate-chunked] plan-loop not located (template vocabulary changed?) — skipping weekly-reference alignment`,
      );
      emitEvent(
        "grounding_gap",
        "Weekly plan structure was not recognized. References were verified against the library catalog, but were not matched to weekly topics.",
      );
    }
    // Humanize citation author spans LAST — after all grounding/alignment,
    // because shortening happens on the final text and must not interfere
    // with verification (only author spans change; titles/URLs untouched).
    if (referencesTextKey) {
      mergedResult[referencesTextKey] = humanizeReferenceEntries(mergedResult[referencesTextKey]);
    }
    // Categorized reference variables (tools + References groups): the model
    // sometimes emits only the Tools group and skips the ~15 book entries
    // (measured live). Rebuild the References group from the catalog pool
    // the references chunk collected. repairReferencesFromCatalog's HTML
    // branch appends a References group to the existing Tools markup.
    for (const key of referencesChunk.keys) {
      if (typeof mergedResult[key] !== "string") continue;
      const entry = entryByName.get(key);
      if (typeof entry?.exampleContent !== "string" || entry.exampleContent.trim().length < 40) continue;
      const text = mergedResult[key];
      // Enforce when the References group is missing OR nearly empty (the
      // model sometimes writes a placeholder sentence instead of entries).
      const bookCount = (text.match(/biblionumber=\d+/g) ?? []).length;
      if (bookCount >= 10) continue;
      const referenceChunkToolTexts = toolTextsByChunk[CHUNK_NAMES.REFERENCES] ?? [];
      console.warn(`[ai/generate-chunked] References-group enforcement (${key}): bookCount < 10, toolTexts=${referenceChunkToolTexts.length}, restoring from catalog`);
      await repairReferencesFromCatalog(
        { keys: [key], name: "references" },
        mergedResult,
        referenceChunkToolTexts,
        [],
        allPlanTopics?.map((t) => t.text) ?? [],
        {
          title: basePromptArgs.courseTitle ?? null,
          code: basePromptArgs.courseCode ?? null,
          description: basePromptArgs.courseDescription ?? null,
        },
        entryByName,
      );
    }
  }
  // Grading dedupe: the model sometimes emits the same component rows twice
  // (Midterm set + an unlabeled Finals copy — measured: Quizzes/Lab/Project/
  // Exam duplicated in one run). The approved syllabi list each component
  // ONCE with its weight; the Midterm/Finals split lives in the formula
  // text, not repeated rows.
  const gradingRows = Object.keys(mergedResult).find(
    (key) => Array.isArray(mergedResult[key]) && /grading/i.test(key),
  );
  if (gradingRows && mergedResult[gradingRows].length > 0) {
    const seen = new Set();
    const deduped = mergedResult[gradingRows].filter((row) => {
      const identity = String(row?.criteria ?? row?.component ?? "").trim().toLowerCase();
      if (!identity || seen.has(identity)) return false;
      seen.add(identity);
      return true;
    });
    if (deduped.length < mergedResult[gradingRows].length) {
      console.warn(`[ai/generate-chunked] grading_system deduped: ${mergedResult[gradingRows].length} → ${deduped.length} rows`);
      emitEvent("deduped", `Removed ${mergedResult[gradingRows].length - deduped.length} duplicate grading component rows.`);
      mergedResult[gradingRows] = deduped;
    }
  }
  // Remove instruction bleed without a subject lexicon.
  // QA evaluation showed off-course instruction words surviving as metaphor sub-bullets
  // in valid weeks ("Stellar analogy: data as cosmic dust forming stars"
  // anchors at 0.21+ because it reuses in-course words).
  // The filter strips distinctive instruction words absent from course text from topic text.
  // The system removes sub-bullets line by line so one invalid bullet does not remove a week.
  const instructionText = String(basePromptArgs.instruction ?? "");
  if (instructionText.trim()) {
    const courseTextLower = [basePromptArgs.courseTitle, basePromptArgs.courseCode, basePromptArgs.courseDescription]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    const TOPIC_FIELD = /^(topics?|content_area|content_areas?|desired_learning_outcomes|week|title)$/i;
    for (const [key, rows] of Object.entries(mergedResult)) {
      if (!Array.isArray(rows) || /outcome|grading|assessment|requirement|measure/i.test(key)) continue;
      let bled = 0;
      mergedResult[key] = rows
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
        // Remove rows where all scrubbed topic fields are empty.
        .filter((row) =>
          row && typeof row === "object"
            ? Object.values(row).some((v) => (typeof v === "string" ? v.trim() !== "" : v != null))
            : true,
        );
      if (bled > 0) {
        console.warn(`[ai/generate-chunked] instruction-bleed scrub: removed ${bled} sub-bullet(s) with instruction-only vocabulary from ${key}`);
      }
    }
  }
  return mergedResult;
}

module.exports = {
  generateFullChunked,
};
