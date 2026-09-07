"use strict";

// Full-draft chunk planning: which template keys group into which generation
// chunk, in what order, and how large each chunk's token budget is. Pure
// functions over the template structure — no LLM, no DB.

const CHUNK_NAMES = {
  METADATA: "metadata",
  OUTCOMES: "outcomes",
  LEARNING_PLAN: "learning_plan",
  ASSESSMENT: "assessment",
  REFERENCES: "references",
};

// Entry label by name — used by the reference-like regex so a key whose name
// is generic but whose label says "References" still routes to the references
// chunk.
function chunkLabelFor(name, structure) {
  const entry = [...(structure?.variables ?? []), ...(structure?.loops ?? [])].find((e) => e?.name === name);
  return entry?.label ?? "";
}

function isReferenceKey(key, structure) {
  // Binding first: the structure's semantic binding is authoritative for
  // revised templates; the name/label regex remains the fallback.
  const entry = [...(structure?.variables ?? []), ...(structure?.loops ?? [])].find(
    (e) => e?.name === key,
  );
  if (entry?.binding === "references") return true;
  return /reference|resource/i.test(`${key} ${chunkLabelFor(key, structure)}`);
}

/**
 * Group template keys into generation chunks: metadata, outcomes,
 * learning_plan, assessment — plus a references chunk appended last (it runs
 * after the learning plan exists, so its citations can be validated against
 * the actual weekly topics). Reference-like keys leave the metadata chunk:
 * they are the one genuinely generative metadata field and need full plan
 * context.
 * @param {string[]} keys - content keys to classify (defaults from structure when empty)
 * @param {object} structure - template structure (variables, loops, sectionOrder)
 * @returns {Array<{name: string, keys: string[]}>}
 */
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

  const variableNames = new Set((structure?.variables || []).map((v) => v.name));

  const chunks = [];
  const referenceKeys = allKeys.filter((key) => isReferenceKey(key, structure));

  // 1. Metadata & Course Info (all scalar variables).
  const metadataVars = allKeys.filter(
    (key) =>
      variableNames.has(key) &&
      !referenceKeys.includes(key) &&
      !/ix_course_assessment_measures|grading_system|course_requirements|cqi/i.test(key),
  );
  if (metadataVars.length > 0) {
    chunks.push({ name: CHUNK_NAMES.METADATA, keys: metadataVars });
  }

  // 2. Outcomes & Alignment (defines canonical CO1..COn).
  const outcomeKeys = allKeys.filter((key) => !referenceKeys.includes(key) && /outcome|objective/i.test(key));
  if (outcomeKeys.length > 0) {
    chunks.push({ name: CHUNK_NAMES.OUTCOMES, keys: outcomeKeys });
  }

  // 3. Learning Plan & Weekly Schedule.
  const planKeys = allKeys.filter((key) => !referenceKeys.includes(key) && /outline|learning_plan|schedule|week/i.test(key));
  if (planKeys.length > 0) {
    chunks.push({ name: CHUNK_NAMES.LEARNING_PLAN, keys: planKeys });
  }

  // 4. Assessment, Tasks & Grading System (everything not yet placed).
  const coveredKeys = new Set([...metadataVars, ...outcomeKeys, ...planKeys]);
  const assessmentKeys = allKeys.filter((key) => !coveredKeys.has(key) && !referenceKeys.includes(key));
  if (assessmentKeys.length > 0) {
    chunks.push({ name: CHUNK_NAMES.ASSESSMENT, keys: assessmentKeys });
  }

  // 5. References & resources — runs LAST, after the learning plan exists.
  if (referenceKeys.length > 0) {
    chunks.push({ name: CHUNK_NAMES.REFERENCES, keys: referenceKeys });
  }

  return chunks.filter((chunk) => chunk.keys.length > 0);
}

/**
 * Estimate the output token budget for a chunk. Rubric-bearing chunks get a
 * bonus floor so long rubric tables are not truncated.
 * @param {string[]} keys - chunk content keys
 * @param {object} structure - template structure
 * @returns {number} estimated tokens
 */
function estimateTokensForChunk(keys, structure) {
  const base = 500;
  const perKey = 800;
  const isRubricChunk = keys.some((key) => /assessment|rubric/i.test(key));
  const hasRubricStructure =
    !isRubricChunk &&
    Array.isArray(structure?.variables) &&
    [...(structure.variables ?? []), ...(structure.loops ?? [])].some(
      (entry) => keys.includes(entry?.name) && /assessment|rubric/i.test(`${entry?.label ?? ""} ${entry?.aiConfig?.promptHint ?? ""}`),
    );
  const rubricBonus = isRubricChunk || hasRubricStructure ? 3000 : 0;
  const estimated = base + keys.length * perKey + rubricBonus;
  if (isRubricChunk || hasRubricStructure) return Math.max(estimated, 6000);
  return estimated;
}

/**
 * Collect ALL learning-plan topics (content_area of the generated weekly
 * rows). Returns null when no plan rows exist yet.
 *
 * Rows are located by SHAPE, not key-name order: multiple loops can carry
 * weekly rows (course_outline_weeks, learning_plan_activities…), and the
 * outline loop sorts first while holding week/topics fields only — picking
/**
 * Collect ALL learning-plan topics (content_area of the generated weekly
 * rows), each as { text, rowType } so institutional-week exemptions can
 * use the template's own row_type marker (survives display-name renames).
 * Returns null when no plan rows exist yet.
 * Rows are located by SHAPE, not key-name order: multiple loops can carry
 * weekly rows (course_outline_weeks, learning_plan_activities…), and the
 * outline loop sorts first while holding week/topics fields only — picking
 * by name-regex silently matched it and returned null topics (observed in a
 * full run: verifier got nothing to check). The plan rows we mean are the
 * ones carrying content_area/topic cells.
 * @param {object} accumulatedContext - generated-so-far chunk results
 * @returns {{text: string, rowType: string|null}[]|null}
 */
function collectPlanTopics(accumulatedContext) {
  const loopEntries = Object.entries(accumulatedContext ?? {}).filter(
    ([, value]) => Array.isArray(value) && value.length > 0 && value.every((row) => row && typeof row === "object"),
  );
  const planLoops = loopEntries.filter(
    ([loopName, rows]) =>
      /outline|learning_plan|schedule|week/i.test(loopName) &&
      // Field names differ across templates. The active template outline column is
      // "topics" (plural). Other templates use "content_area" or "topic".
      // The parser accepts all three names.
      // Missing a variant reduces topic coverage and limits the subject gate
      // to description matching only.
      // QA finding: "topics" was missing, and the system dropped all outline topics.
      rows.some(
        (row) =>
          typeof row?.content_area === "string" ||
          typeof row?.topic === "string" ||
          typeof row?.topics === "string",
      ),
  );
  const topics = [];
  const seenTexts = new Set();
  for (const [, rows] of planLoops) {
    for (const row of rows) {
      const text =
        (typeof row?.content_area === "string" && row.content_area.trim()) ||
        (typeof row?.topic === "string" && row.topic.trim()) ||
        (typeof row?.topics === "string" && row.topics.trim()) ||
        "";
      if (text && !seenTexts.has(text)) {
        seenTexts.add(text);
        topics.push({ text, rowType: typeof row?.row_type === "string" ? row.row_type : null });
      }
    }
  }
  return topics.length > 0 ? topics : null;
}

// Institutional (non-academic) plan rows that must never become catalog
// search queries. Row_type marker is authoritative (the template's own
// institutional-week vocabulary); the regex is the fallback for rows
// without a marker. Same concept as isAcademicTopic in the references
// domain — kept inline here rather than imported: the verifier EXEMPTS
// these from coverage checks, and the sampler must EXCLUDE them from
// searches, or the search lands in nursing/education literature
// ("Assessment, Reflection, Engagement" is clinical-education vocabulary
// — measured: the CARE-week query returned nurse-educator and
// formative-assessment books). The two rules must change together.
const NON_ACADEMIC_TOPIC_PATTERN = /\bcare\s*week\b|consultation|orientation|final\s+exam|integration/i;

function isInstitutionalTopic(topicEntry) {
  if (typeof topicEntry?.rowType === "string" && topicEntry.rowType.toLowerCase().includes("care")) {
    return true;
  }
  return NON_ACADEMIC_TOPIC_PATTERN.test(String(topicEntry?.text ?? ""));
}

/**
 * Catalog-search queries for the references chunk: sample across the term so
 * the pool spans the whole course (first/middle/last thirds). The verifier
 * checks ALL topics — see collectPlanTopics — while the model's query count
 * is capped so the lookup pool stays small (measured: big pools push flash
 * models to write from memory instead of transcribing returned entries).
 * 5 seeds (not 3): 3-sample runs left whole topic bands unsearched — the
 * tool pool had no Python/networks/DB books for the model to select
 * (measured: 5/15 topics covered with 3 seeds; 4 of 5 simulated seeds
 * returned strong on-topic pools for previously-uncovered bands).
 * @param {object} accumulatedContext - generated-so-far chunk results
 * @returns {string[]|null}
 */
function deriveTopicQueries(accumulatedContext) {
  const MAX_TOPIC_QUERIES = 5;
  const allTopics = collectPlanTopics(accumulatedContext);
  if (!allTopics) return null;
  // Only academic topics make useful queries — institutional rows pollute
  // the pool (see isInstitutionalTopic above).
  const academicTopics = allTopics.filter((topic) => !isInstitutionalTopic(topic)).map((topic) => topic.text);
  if (academicTopics.length === 0) return null;
  if (academicTopics.length <= MAX_TOPIC_QUERIES) return academicTopics;
  const step = (academicTopics.length - 1) / (MAX_TOPIC_QUERIES - 1);
  const picked = [];
  for (let i = 0; i < MAX_TOPIC_QUERIES; i++) {
    const topic = academicTopics[Math.round(i * step)];
    if (!picked.includes(topic)) picked.push(topic);
  }
  return picked.length > 0 ? picked : academicTopics.slice(0, MAX_TOPIC_QUERIES);
}

module.exports = {
  CHUNK_NAMES,
  classifyKeysToChunks,
  estimateTokensForChunk,
  collectPlanTopics,
  deriveTopicQueries,
};
