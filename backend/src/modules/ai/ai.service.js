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
  getLoopArrayBounds,
} = require("../templates/utils/ai-template-schema");
const { poAnchorText } = require("../templates/structure/program-outcomes");
const { TERM_WEEKS } = require("../templates/utils/constants");
const { prisma } = require("../../shared/lib/db");
const { Prisma } = require("../../shared/lib/db/generated/prisma");
const { AppError } = require("../../shared/utils/AppError");
const { generateText, stepCountIs, tool } = require("ai");
const { getVercelModel } = require("./llm/client");
const aiQueue = require("./queue");
const { embedOne } = require("../book-lookup/infrastructure/embedding.model");
const { findBooksByVectorSimilarity } = require("../book-lookup/embedding.repository");
const {
  activeLoopsFor,
  findPartialRowDefects,
  stripAllEmptyRows,
  verifyReferenceRows,
  checkWeightConflicts,
  findVocabularyDefects,
  findDuplicateReferences,
  findOutcomeVerbDuplicates,
  findBareOutcomeCodes,
  findIndicatorArtifactDefects,
  findLearningPlanToolDefects,
  findLearningPlanReferenceDefects,
  findRubricProseDefects,
  findOutlineCompletenessDefects,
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

function classifyKeysToChunks(keys, structure) {
  // Template-driven chunking: group section keys by their sectionTitle groups in
  // document order (structure.sectionOrder + structure.sections come from the
  // classification enrichment). Falls back to the legacy keyword map when the
  // template predates sectionOrder.
  const allKeys = keys && keys.length ? keys : Object.keys(structure || {});
  const order = Array.isArray(structure?.sectionOrder) ? structure.sectionOrder : [];
  const sectionLabels = new Map(
    (Array.isArray(structure?.sections) ? structure.sections : []).map((s) => [s.id, s.label || s.id]),
  );

  if (order.length > 0) {
    const active = order.filter((name) => allKeys.includes(name));
    const groupMap = new Map();
    for (const name of active) {
      const group = sectionLabels.get(name) || "content";
      if (!groupMap.has(group)) groupMap.set(group, []);
      groupMap.get(group).push(name);
    }
    let chunks = [...groupMap.entries()].map(([name, chunkKeys]) => ({ name, keys: chunkKeys }));

    // dependsOn-aware ordering: if a member of chunk A depends on a member of
    // chunk B, B must generate first (stable topological pass).
    const dependsOnMap = new Map();
    for (const s of Array.isArray(structure?.sections) ? structure.sections : []) {
      for (const dep of s.aiConfig?.dependsOn ?? []) dependsOnMap.set(s.id, dep);
    }
    const posIn = new Map(active.map((name, i) => [name, i]));
    const chunkPos = (chunk) => Math.min(...chunk.keys.map((k) => posIn.get(k) ?? Number.MAX_SAFE_INTEGER));
    for (let pass = 0; pass < chunks.length; pass++) {
      let moved = false;
      for (const chunk of chunks) {
        for (const key of chunk.keys) {
          const dep = dependsOnMap.get(key);
          if (!dep) continue;
          const depChunkIdx = chunks.findIndex((ch) => ch.keys.includes(dep));
          const ownIdx = chunks.indexOf(chunk);
          if (depChunkIdx > ownIdx) {
            const [depChunk] = chunks.splice(depChunkIdx, 1);
            chunks.splice(ownIdx, 0, depChunk);
            moved = true;
          }
        }
      }
      if (!moved) break;
    }
    chunks.sort((a, b) => chunkPos(a) - chunkPos(b));
    return chunks.filter((ch) => ch.keys.length);
  }

  const chunks = [];
  const chunkMap = {
    header: ["header", "title", "courseTitle", "courseCode"],
    courseInfo: ["courseInfo", "courseDescription", "prerequisites"],
    outcomes: ["outcomes", "courseOutcomes", "programOutcomes", "objectives"],
    outline: ["outline", "weeklySchedule", "curriculum", "topics"],
    content: ["content", "learningContent", "modules"],
    alignment: ["alignment", "alignmentMatrix", "poMapping"],
    assessment: ["assessment", "grading", "evaluation", "requirements"],
    resources: ["resources", "references", "books", "materials"],
    policies: ["policies", "rules", "guidelines"],
  };
  for (const chunkName of CHUNK_ORDER) {
    const keywords = chunkMap[chunkName] || [chunkName];
    const matched = allKeys.filter((k) => keywords.some((kw) => k.toLowerCase().includes(kw.toLowerCase()) || kw.toLowerCase().includes(k.toLowerCase())));
    if (matched.length) chunks.push({ name: chunkName, keys: matched });
  }
  const covered = new Set(chunks.flatMap((c) => c.keys));
  const remaining = allKeys.filter((k) => !covered.has(k));
  if (remaining.length) {
    if (chunks.length) chunks.push({ name: "remaining", keys: remaining });
    else chunks.push({ name: "default", keys: remaining });
  }
  return chunks.filter((c) => c.keys.length);
}

function estimateTokensForChunk(keys, structure) {
  // Rough estimate: 800 tokens per section key + overhead; rubric-heavy chunks need more (15-30w * 4 bands * 4-5 criteria = dense prose)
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
  // Rubric chunks need headroom for 15-30w per band * 4 bands * 4-5 criteria
  if (isRubricChunk || hasRubricStructure) return Math.max(estimated, 6000);
  return estimated;
}

async function generateChunkWithRetry({ llmModel, systemPrompt, syllabusPrompt, zodSchema, structure, schemaOptions, tools, maxTokens, attempt = 0, toolCollector }) {
  const MAX_RETRIES = 2; // non-busy errors keep the original short retry budget
  const BUSY_MAX_RETRIES = 4;
  let lastErr;
  let validationFeedback = "";
  for (let i = 0; i <= BUSY_MAX_RETRIES; i++) {
    try {
      return await generateOnce({
        llmModel,
        systemPrompt,
        syllabusPrompt: syllabusPrompt + validationFeedback,
        zodSchema,
        structure,
        schemaOptions,
        tools,
        maxTokens,
        toolCollector,
      });
    } catch (err) {
      lastErr = err;
      // Validation rejections must reach the model: the Zod message names the
      // exact required row count ("Array must contain exactly N element(s)") —
      // feed it back verbatim so retries can match pinned row counts.
      if (/AI output failed validation|AI returned invalid JSON/.test(String(err?.message))) {
        validationFeedback = `\n\nPREVIOUS OUTPUT REJECTED \u2014 ${err.message}. Regenerate every rejected array with EXACTLY the row count stated in the OUTPUT JSON SHAPE.`;
      }
      const isBusy = isProviderBusyError(err);
      const maxRetries = isBusy ? BUSY_MAX_RETRIES : MAX_RETRIES;
      if (i === maxRetries) throw err;
      await sleep(isBusy ? busyDelayMs(i) : 500 * (i + 1));
    }
  }
  throw lastErr;
}

async function generateFullChunked({ llmModel, systemPrompt, basePromptArgs, structure, schemaOptions, tools, contextSections, lockedFields }) {
  // sectionOrder holds the real content keys (variable/loop names) when the
  // template is classification-enriched; Object.keys(structure) would only
  // return the container arrays ("variables"/"loops"/...).
  const allKeys = Array.isArray(structure?.sectionOrder)
    ? structure.sectionOrder
    : Object.keys(structure || {});
  const chunks = classifyKeysToChunks(allKeys, structure);
  let accumulatedContext = { ...contextSections };
  let mergedResult = {};
  const loops = activeLoopsFor(structure, { ...schemaOptions, mode: "full" });
  const referenceLoopNames = loops.map((l) => l.name).filter((n) => /reference|resource/i.test(n));
  const toolTexts = [];
  let warnedNoFormulaHost = false;
  for (const chunk of chunks) {
    const chunkTokens = estimateTokensForChunk(chunk.keys, structure);
    // Build prompt with accumulated context for uniformity
    const { getSyllabusPrompt, getRevisionPrompt } = require("./utils/prompts");
    const formulaHostKey = pickFormulaHostKey({ structure, includeKeys: chunk.keys, lockedFields });
    if (!formulaHostKey && !warnedNoFormulaHost) {
      warnedNoFormulaHost = true;
      if (hasFormulaSignalKeys(structure)) {
        console.warn("[ai.service] grade formula: no unlocked host key in scope for any chunk \u2014 skipping formula placement");
      }
    }
    const promptArgs = { ...basePromptArgs, includeKeys: chunk.keys, contextSections: accumulatedContext, structure, formulaHostKey, lockedFields };
    const buildChunkPrompt = (extraFeedback) => {
      const base = basePromptArgs.isRevision ? getRevisionPrompt(promptArgs) : getSyllabusPrompt(promptArgs);
      return extraFeedback ? base + extraFeedback : base;
    };
    let syllabusPrompt = buildChunkPrompt(false);
    // Derive chunk-specific schema subset: segment mode so bounds/validation are per-chunk
    // and expectedLoopRowCounts (pinned counts) propagate to each chunk schema.
    const chunkSchemaOptions = { ...schemaOptions, mode: "segment", includeKeys: chunk.keys, targetSection: undefined };
    const chunkZodSchema = buildZodSchema(structure, chunkSchemaOptions);
    let result = await generateChunkWithRetry({
      llmModel,
      systemPrompt,
      syllabusPrompt,
      zodSchema: chunkZodSchema,
      structure,
      schemaOptions: chunkSchemaOptions,
      tools,
      maxTokens: Math.min(Math.max(chunkTokens, 4000), 16000),
      toolCollector: toolTexts,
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
    if (defects.length > 0) {
      const retryPrompt = buildChunkPrompt(buildQualityFeedback({ partialDefects: defects }));
      try {
        const retryResult = await generateChunkWithRetry({
          llmModel,
          systemPrompt,
          syllabusPrompt: retryPrompt,
          zodSchema: chunkZodSchema,
          structure,
          schemaOptions: chunkSchemaOptions,
          tools,
          maxTokens: Math.min(Math.max(chunkTokens, 4000), 16000),
          toolCollector: toolTexts,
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
      } catch (retryErr) {
        console.warn("[ai.service] partial-row retry failed; keeping first output:", retryErr?.message);
      }
    }
    stripAllEmptyRowsFrom(result);
    const remainingDefects = defectsIn(result).filter((d) => d.rowIndex >= 0);
    if (remainingDefects.length > 0) {
      console.warn("[ai.service] partial rows left as-is:", JSON.stringify(remainingDefects));
    }

    // Outcome vocabulary fidelity: reject invented acronyms (ILO/PEO/TLO) and
    // orphan outcome codes; one feedback retry naming the exact violations.
    const vocabularyDefects = findVocabularyDefects(result);
    const verbDuplicates = findOutcomeVerbDuplicates(result);
    const bareOutcomeCodes = findBareOutcomeCodes(result);
    const vocabCountIn = (obj) => {
      const defects = findVocabularyDefects(obj);
      const verbs = findOutcomeVerbDuplicates(obj);
      const bare = findBareOutcomeCodes(obj);
      return defects.bannedTokens.length + defects.orphans.length + verbs.count + bare.count;
    };
    if (vocabCountIn(result) > 0) {
      const retryPrompt = buildChunkPrompt(
        buildQualityFeedback({
          vocabularyDefects,
          verbDuplicates: verbDuplicates.count > 0 ? verbDuplicates : null,
          bareOutcomeCodes: bareOutcomeCodes.count > 0 ? bareOutcomeCodes : null,
        }),
      );
      try {
        const retryResult = await generateChunkWithRetry({
          llmModel,
          systemPrompt,
          syllabusPrompt: retryPrompt,
          zodSchema: chunkZodSchema,
          structure,
          schemaOptions: chunkSchemaOptions,
          maxTokens: Math.min(Math.max(chunkTokens, 4000), 16000),
          toolCollector: toolTexts,
        });
        for (const k of chunk.keys) {
          if (
            result[k] !== undefined &&
            retryResult[k] !== undefined &&
            vocabCountIn({ [k]: retryResult[k] }) <
              vocabCountIn({ [k]: result[k] })
          ) {
            result[k] = retryResult[k];
          }
        }
      } catch (_) {
        // keep original chunk output on any retry failure
      }
    }

    // Reference grounding fidelity: verify this chunk's reference rows against
    // collected lookupBook outputs; one verbatim-citation retry when >30% fail.
    const chunkRefLoops = referenceLoopNames.filter((n) => chunk.keys.includes(n));
    if (chunkRefLoops.length > 0 && toolTexts.length > 0) {
      const refStats = verifyReferenceRows(result, chunkRefLoops, toolTexts);
      const duplicateRefs = findDuplicateReferences(result, chunkRefLoops);
      const refFailed =
        refStats.total > 0 && refStats.unverified / refStats.total > 0.3;
      if (refFailed || duplicateRefs.count > 0) {
        const refFeedback = buildQualityFeedback({
          refStats: refFailed ? refStats : null,
          duplicateRefs: duplicateRefs.count > 0 ? duplicateRefs : null,
        });
        try {
          const refRetry = await generateChunkWithRetry({
            llmModel,
            systemPrompt,
            syllabusPrompt: buildChunkPrompt(refFeedback),
            zodSchema: chunkZodSchema,
            structure,
            schemaOptions: chunkSchemaOptions,
            tools,
            maxTokens: Math.min(Math.max(chunkTokens, 4000), 16000),
            toolCollector: toolTexts,
          });
          for (const n of chunkRefLoops) {
            if (refRetry[n] && Array.isArray(refRetry[n])) {
              const afterStats = verifyReferenceRows({ [n]: refRetry[n] }, [n], toolTexts);
              if (afterStats.unverified <= refStats.unverified) result[n] = refRetry[n];
            }
          }
        } catch (_) {
          // keep first output; LLM-recall fallback below
        }
        const finalStats = verifyReferenceRows(result, chunkRefLoops, toolTexts);
        if (finalStats.unverified > 0) {
          console.warn(`[ai.service] ${finalStats.unverified}/${finalStats.total} references unverified against tool results (kept as-is)`);
        }
        const leftoverDups = findDuplicateReferences(result, chunkRefLoops);
        if (leftoverDups.count > 0) {
          console.warn(`[ai.service] ${leftoverDups.count} duplicate reference pairs remain (kept as-is)`);
        }
      }
    }

    // Rubric prose fidelity (chunked path): each band must be 15-30w; one feedback retry expanding short bands.
    // Previously this check existed only in the non-chunked single-shot quality gate, so chunked generation never self-corrected.
    const chunkRubricDefects = findRubricProseDefects(result, structure);
    if (chunkRubricDefects.count > 0) {
      const rubricFeedback = buildQualityFeedback({ rubricProseDefects: chunkRubricDefects });
      try {
        const rubricRetry = await generateChunkWithRetry({
          llmModel,
          systemPrompt,
          syllabusPrompt: buildChunkPrompt(rubricFeedback),
          zodSchema: chunkZodSchema,
          structure,
          schemaOptions: chunkSchemaOptions,
          tools,
          maxTokens: Math.min(Math.max(chunkTokens, 6000), 16000),
          toolCollector: toolTexts,
        });
        // Adopt per-key improvements where retry reduces rubric defects for that chunk's keys
        const rubricKeysInChunk = new Set(chunkRubricDefects.defects.map((d) => d.key));
        for (const k of chunk.keys) {
          if (rubricRetry[k] === undefined || result[k] === undefined) continue;
          if (!rubricKeysInChunk.has(k)) continue;
          const before = findRubricProseDefects({ [k]: result[k] }, structure).count;
          const after = findRubricProseDefects({ [k]: rubricRetry[k] }, structure).count;
          if (after < before || after === 0) result[k] = rubricRetry[k];
        }
        // If whole-chunk retry eliminates all rubric defects, adopt wholesale
        if (findRubricProseDefects(rubricRetry, structure).count === 0) {
          for (const k of chunk.keys) if (rubricRetry[k] !== undefined) result[k] = rubricRetry[k];
        }
      } catch (_) {
        // keep first output on retry failure
      }
      const finalRubric = findRubricProseDefects(result, structure);
      if (finalRubric.count > 0) {
        console.warn(`[ai.service] ${finalRubric.defects.reduce((s, d) => s + d.badCells, 0)} rubric bands still <15w after retry (kept as-is): ${JSON.stringify(finalRubric.defects.slice(0, 2))}`);
      }
    }

    // Merge and accumulate
    mergedResult = { ...mergedResult, ...result };
    accumulatedContext = { ...accumulatedContext, ...result };
  }
  return mergedResult;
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
      const parts = [`${i + 1}. Title: ${b.title || "(untitled)"}`];
      if (authors) parts.push(`Authors: ${authors}`);
      if (year) parts.push(`Year: ${year}`);
      else parts.push("Year: (unknown)");
      if (b.publisher) parts.push(`Publisher: ${b.publisher}`);
      if (url) parts.push(`URL: ${url}`);
      if (doi) parts.push(`DOI: ${doi}`);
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
// Creation-aware anchoring: resolve exact row counts from the syllabus's
// CURRENT contents / PO selection instead of the static template snapshot.
// Precedence per loop: outcome-anchor count > existing-contents count >
// template bounds (rowSpan/config). Partially locked anchor loops get
// per-row locked cells; unlocked alignment loops (CO/CI matrices) get their
// row count pinned to the same anchored PO count. Returns null when nothing
// can be resolved so callers fall back to static lockedFields.
function deriveCreationAnchors(
  structure,
  lockedFields,
  contents,
  selectedProgramOutcomes = [],
) {
  const resolvedLockedFields = { ...(lockedFields ?? {}) };
  const expectedLoopRowCounts = {};
  const selectedPOs = Array.isArray(selectedProgramOutcomes)
    ? selectedProgramOutcomes.filter(Boolean)
    : [];
  const anchoredPOCount = resolveAnchoredPoCount(
    structure,
    contents,
    selectedPOs,
  );
  let pinnedAny = false;

  for (const loop of structure?.loops ?? []) {
    if (isLoopFullyLocked(loop, new Set([loop?.name]))) continue;
    if (!editableLoopFields(loop).length) continue;
    const snapshot = resolvedLockedFields[loop?.name];
    const hasSnapshot =
      Array.isArray(snapshot) && snapshot.length > 0 ? snapshot : null;
    const anchorFields = (loop.fields ?? []).filter(
      (field) =>
        field &&
        field.locked &&
        /^outcome|program.?outcome/i.test(`${field.name ?? ""} ${field.label ?? ""}`),
    );

    // Per-row anchors: prefer rows already seeded in the draft contents; skip
    // all-empty/wiped rows instead of anchoring to blank cells. When contents
    // carry no usable anchors, rebuild them from the selected POs themselves
    // (same format buildAnchoredRows uses at draft creation).
    if (hasSnapshot && anchorFields.length > 0) {
      const rows = Array.isArray(contents?.[loop.name]) ? contents[loop.name] : [];
      const usableRows = rows.filter((row) =>
        anchorFields.some(
          (field) =>
            typeof row?.[field.name] === "string" && row[field.name].trim().length > 0,
        ),
      );
      if (usableRows.length > 0) {
        expectedLoopRowCounts[loop.name] = usableRows.length;
        resolvedLockedFields[loop.name] = usableRows.map((row) =>
          Object.fromEntries(
            anchorFields
              .map((field) => [
                field.name,
                typeof row?.[field.name] === "string" ? row[field.name] : "",
              ])
              .filter(([, value]) => value.trim().length > 0),
          ),
        );
        pinnedAny = true;
        continue;
      }
      if (anchoredPOCount > 0) {
        const primaryAnchor = anchorFields[0];
        resolvedLockedFields[loop.name] = selectedPOs.map((po, index) => ({
          [primaryAnchor.name]: poAnchorText(po, index),
        }));
        expectedLoopRowCounts[loop.name] = selectedPOs.length;
        pinnedAny = true;
        continue;
      }
      // No usable anchors anywhere: leave anchor cells dynamic rather than
      // pinning them to stale/blank counts, but still fall through so the
      // loop's existing row count is preserved below.
    }

    // Unlocked outcome-bearing loops (e.g. CO/CI alignment matrices): pin the
    // row count to the anchored PO count so every matrix stays 1:1 with the
    // program-outcome rows.
    if (!hasSnapshot && anchoredPOCount > 0 && isOutcomeBearingLoop(loop)) {
      expectedLoopRowCounts[loop.name] = anchoredPOCount;
      pinnedAny = true;
      continue;
    }

    // Row-count stability: any other loop that already carries rows in the
    // draft's current contents keeps its existing size — regeneration must
    // not shrink or inflate the instructor's structure. Outcome-anchor
    // counts above take precedence; empty loops keep template bounds.
    const existingRows = Array.isArray(contents?.[loop.name])
      ? contents[loop.name].length
      : 0;
    if (existingRows > 0) {
      expectedLoopRowCounts[loop.name] = existingRows;
      pinnedAny = true;
    }
  }
  return pinnedAny ? { resolvedLockedFields, expectedLoopRowCounts } : null;
}

// Anchored PO count: the instructor's selection wins; otherwise derive from
// the seeded multiline program_outcomes text, then from any filled outcome
// anchor rows in the draft contents. Zero/absent means "unknown" — callers
// must not pin counts in that case.
function resolveAnchoredPoCount(structure, contents, selectedPOs) {
  if (selectedPOs.length > 0) return selectedPOs.length;
  const poText =
    typeof contents?.program_outcomes === "string" ? contents.program_outcomes : "";
  const lines = poText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > 0) return lines.length;
  for (const loop of structure?.loops ?? []) {
    if (!isOutcomeBearingLoop(loop)) continue;
    const anchorField = (loop.fields ?? []).find((f) =>
      /^outcome|program.?outcome|objective/i.test(`${f?.name ?? ""} ${f?.label ?? ""}`),
    );
    if (!anchorField) continue;
    const rows = Array.isArray(contents?.[loop.name]) ? contents[loop.name] : [];
    const filled = rows.filter(
      (row) =>
        typeof row?.[anchorField.name] === "string" && row[anchorField.name].trim(),
    ).length;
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
  if (includesReferences) {
    tools.lookupBook = tool({
      description: "Search the library catalog for textbooks related to a course topic. Use this to find authoritative references for each major topic area.",
      inputSchema: z.object({
        query: z.string().describe("A search query for finding relevant textbooks (course name, topic, or subtopic)"),
      }),
      execute: async ({ query }) => {
        try {
          const queryVector = await embedOne(query);
          const vecResults = await findBooksByVectorSimilarity(queryVector, { limit: 20 });
          if (!vecResults || vecResults.length === 0) return "No textbooks found for this query.";
          const ids = vecResults.map((r) => r.id);
          const full = await prisma.book.findMany({
            where: { id: { in: ids } },
            include: { authors: true },
          });
          const orderMap = new Map(ids.map((id, i) => [id, i]));
          full.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
          return formatReferenceBooks(full);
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

  
  const enabledCount = Object.keys(structure || {}).length;
  if (mode === "full" && enabledCount > 6) {
    const basePromptArgs = {
      mock_curriculum,
      courseTitle: effectiveCourseDescription?.slice(0, 100) || course?.title || "Course",
      courseDescription: effectiveCourseDescription,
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
      systemPrompt,
      basePromptArgs,
      structure,
      schemaOptions,
      tools,
      contextSections,
      lockedFields: resolvedLockedFields,
    });
    const finalResult = chunkedResult;
    // Cross-section weight consistency can span multiple chunks; a targeted
    // retry is not possible here, so surface it for observability only.
    const weightStats = checkWeightConflicts(finalResult);
    if (weightStats.conflict) {
      console.warn("[ai.service] conflicting assessment weights across chunked sections:", JSON.stringify(weightStats.totals));
    }
    // Cache and return early for chunked path
    const cacheKey = finalSuggestionKey({ syllabusId, mode, targetSection, includeKeys, currentContents, instruction, courseId, courseDescription, yearLevel, selectedPO, contextSections, settings: { academicYear: academicYearLabel, semester: semesterLabel, termWeeks } });
    setCachedFinalSuggestion(cacheKey, finalResult);
    return finalResult;
  }
  const toolTexts = [];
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

  // Quality gate (single combined feedback retry):
  // 1. partial-row defects (>half-empty rows),
  // 2. reference grounding fidelity vs collected lookupBook outputs,
  // 3. cross-section percentage-weight consistency.
  const loops = activeLoopsFor(structure, schemaOptions);
  const referenceLoopNames = loops.map((l) => l.name).filter((n) => /reference|resource/i.test(n));
  const partialDefects = findPartialRowDefects(result, loops);
  const refStats =
    referenceLoopNames.length > 0 && toolTexts.length > 0
      ? verifyReferenceRows(result, referenceLoopNames, toolTexts)
      : null;
  const refFailed = refStats && refStats.total > 0 && refStats.unverified / refStats.total > 0.3;
  const weightStats = checkWeightConflicts(result);
  const vocabularyDefects = findVocabularyDefects(result);
  const hasVocabularyDefects =
    vocabularyDefects.bannedTokens.length > 0 || vocabularyDefects.orphans.length > 0;
  const duplicateRefs =
    referenceLoopNames.length > 0
      ? findDuplicateReferences(result, referenceLoopNames)
      : { count: 0, duplicates: [] };
  const hasDuplicateRefs = duplicateRefs.count > 0;
  const verbDuplicates = findOutcomeVerbDuplicates(result);
  const hasVerbDuplicates = verbDuplicates.count > 0;
  const bareOutcomeCodes = findBareOutcomeCodes(result);
  const hasBareOutcomeCodes = bareOutcomeCodes.count > 0;
  const artifactDefects = findIndicatorArtifactDefects(result, structure);
  const hasArtifactDefects = artifactDefects.count > 0;
  const lpToolDefects = findLearningPlanToolDefects(result, structure);
  const hasLpToolDefects = lpToolDefects.count > 0;
  const lpRefDefects = findLearningPlanReferenceDefects(result, structure);
  const hasLpRefDefects = lpRefDefects.count > 0;
  const rubricProseDefects = findRubricProseDefects(result, structure);
  const hasRubricProseDefects = rubricProseDefects.count > 0;
  const outlineDefects = findOutlineCompletenessDefects(result, structure, termWeeks);
  const hasOutlineDefects = outlineDefects.count > 0;
  if (
    partialDefects.length > 0 ||
    refFailed ||
    weightStats.conflict ||
    hasVocabularyDefects ||
    hasDuplicateRefs ||
    hasVerbDuplicates ||
    hasBareOutcomeCodes ||
    hasArtifactDefects ||
    hasLpToolDefects ||
    hasLpRefDefects ||
    hasRubricProseDefects ||
    hasOutlineDefects
  ) {
    const retryPrompt = syllabusPrompt + buildQualityFeedback({ partialDefects, refStats: refFailed ? refStats : null, weightStats, vocabularyDefects, duplicateRefs: hasDuplicateRefs ? duplicateRefs : null, verbDuplicates: hasVerbDuplicates ? verbDuplicates : null, bareOutcomeCodes: hasBareOutcomeCodes ? bareOutcomeCodes : null, artifactDefects: hasArtifactDefects ? artifactDefects : null, lpToolDefects: hasLpToolDefects ? lpToolDefects : null, lpRefDefects: hasLpRefDefects ? lpRefDefects : null, rubricProseDefects: hasRubricProseDefects ? rubricProseDefects : null, outlineDefects: hasOutlineDefects ? outlineDefects : null });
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
      // Adopt per-key improvements only; never destroy valid first-pass content.
      const problemKeys = new Set(partialDefects.map((d) => d.key));
      if (refFailed || hasDuplicateRefs) problemKeys.add(referenceLoopNames[0]);
      if (weightStats.conflict) {
        Object.keys(weightStats.totals).forEach((k) => problemKeys.add(k));
      }
      if (hasArtifactDefects) artifactDefects.defects.forEach((d) => problemKeys.add(d.key));
      if (hasLpToolDefects) lpToolDefects.defects.forEach((d) => problemKeys.add(d.key));
      if (hasLpRefDefects) lpRefDefects.defects.forEach((d) => problemKeys.add(d.key));
      if (hasRubricProseDefects) rubricProseDefects.defects.forEach((d) => problemKeys.add(d.key));
      if (hasOutlineDefects) outlineDefects.defects.forEach((d) => problemKeys.add(d.key));
      for (const k of problemKeys) {
        if (retried[k] === undefined) continue;
        const improved =
          findPartialRowDefects({ [k]: retried[k] }, loops).length <=
            findPartialRowDefects({ [k]: result[k] }, loops).length &&
          (!weightStats.conflict || !checkWeightConflicts({ [k]: retried[k] }).conflict);
        if (improved) result[k] = retried[k];
      }
      const beforeVocab = findVocabularyDefects(result);
      const afterVocab = findVocabularyDefects(retried);
      const beforeVerbs = findOutcomeVerbDuplicates(result).count;
      const afterVerbs = findOutcomeVerbDuplicates(retried).count;
      const beforeDups =
        referenceLoopNames.length > 0
          ? findDuplicateReferences(result, referenceLoopNames).count
          : 0;
      const afterDups =
        referenceLoopNames.length > 0
          ? findDuplicateReferences(retried, referenceLoopNames).count
          : 0;
      const vocabImproved =
        afterVocab.bannedTokens.length + afterVocab.orphans.length <
        beforeVocab.bannedTokens.length + beforeVocab.orphans.length;
      const beforeBare = findBareOutcomeCodes(result).count;
      const afterBare = findBareOutcomeCodes(retried).count;
      const beforeArtifact = findIndicatorArtifactDefects(result, structure).count;
      const afterArtifact = findIndicatorArtifactDefects(retried, structure).count;
      const beforeLpTool = findLearningPlanToolDefects(result, structure).count;
      const afterLpTool = findLearningPlanToolDefects(retried, structure).count;
      const beforeLpRef = findLearningPlanReferenceDefects(result, structure).count;
      const afterLpRef = findLearningPlanReferenceDefects(retried, structure).count;
      const beforeRubric = findRubricProseDefects(result, structure).count;
      const afterRubric = findRubricProseDefects(retried, structure).count;
      const beforeOutline = findOutlineCompletenessDefects(result, structure, termWeeks).count;
      const afterOutline = findOutlineCompletenessDefects(retried, structure, termWeeks).count;
      if (
        vocabImproved ||
        afterVerbs < beforeVerbs ||
        (beforeDups > 0 && afterDups < beforeDups) ||
        afterBare < beforeBare ||
        afterArtifact < beforeArtifact ||
        afterLpTool < beforeLpTool ||
        afterLpRef < beforeLpRef ||
        afterRubric < beforeRubric ||
        afterOutline < beforeOutline
      ) {
        result = retried;
      }
    } catch (retryErr) {
      console.warn("[ai.service] quality-retry failed; keeping first output:", retryErr?.message);
    }
    const leftover = findPartialRowDefects(result, loops);
    if (leftover.length > 0) console.warn("[ai.service] partial rows left as-is:", JSON.stringify(leftover));
    if (refStats) {
      const finalRefs = verifyReferenceRows(result, referenceLoopNames, toolTexts);
      if (finalRefs.unverified > 0) {
        console.warn(`[ai.service] ${finalRefs.unverified}/${finalRefs.total} references unverified against tool results (kept as-is)`);
      }
    }
    if (checkWeightConflicts(result).conflict) {
      console.warn("[ai.service] conflicting assessment weights remain across sections");
    }
  }
  stripAllEmptyRows(result, loops);

  return {
    mode,
    targetSection: mode === "section" ? schemaOptions.targetSection : undefined,
    suggestion: mode === "section" ? pickSection(result, schemaOptions.targetSection) : result,
  };
}

async function generateOnce({ llmModel, systemPrompt, syllabusPrompt, zodSchema, structure, schemaOptions, tools, maxTokens = 16000, toolCollector }) {
  const hasTools = Object.keys(tools ?? {}).length > 0;
  const result = await generateText({
    model: hasTools ? getVercelModel({ extraBody: { thinking: { type: "disabled" } } }) : llmModel,
    system: systemPrompt,
    prompt: syllabusPrompt,
    ...(hasTools
      ? { tools, stopWhen: stepCountIs(15) }
      : {}),
    temperature: 0.2,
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
    throw new ProviderBusyError(
      endedOnTools
        ? "Model spent budget on tool calls and produced no JSON content"
        : `Provider returned busy/non-JSON payload (len=${rawOutput.trim().length})`,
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
  const firstBrace = cleanText.indexOf("{");
  const lastBrace = cleanText.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1) {
    cleanText = cleanText.substring(firstBrace, lastBrace + 1);
  }

  let parsed;
  try {
    parsed = JSON.parse(cleanText);
  } catch (parseError) {
    logBadPayload(rawText);
    const err = new AppError("AI returned invalid JSON", 502);
    err.status = "AI_INVALID_JSON";
    throw err;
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
    select: { title: true },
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
      courses: { select: { title: true } },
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
        isProviderBusyError(err) || /rate.?limit|quota|too many requests|provider busy/i.test(msg);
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
