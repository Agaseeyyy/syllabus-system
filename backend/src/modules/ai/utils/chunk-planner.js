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
 * Derive up to 3 catalog-search queries for the references chunk from the
 * actual learning-plan topics (content_area of the generated weekly rows),
 * so citations cover what the course teaches. Falls back to null when no
 * plan rows exist yet.
 * @param {object} accumulatedContext - generated-so-far chunk results
 * @returns {string[]|null}
 */
function deriveTopicQueries(accumulatedContext) {
  const MAX_TOPIC_QUERIES = 3;
  const planRows = Object.entries(accumulatedContext ?? {}).find(
    ([, value]) => Array.isArray(value) && value.length > 0 && value.every((row) => row && typeof row === "object"),
  );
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
    const topic = topics[Math.round(i * step)];
    if (!picked.includes(topic)) picked.push(topic);
  }
  return picked.length > 0 ? picked : topics.slice(0, MAX_TOPIC_QUERIES);
}

module.exports = {
  CHUNK_NAMES,
  classifyKeysToChunks,
  estimateTokensForChunk,
  deriveTopicQueries,
};
