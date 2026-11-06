"use strict";
const { learningPlanColumnRoles, fieldByMeaning } = require("../../templates");
const { capTopicLines } = require("../references/subject-anchor");
const { AppError } = require("../../../shared/utils/AppError");
const { isAcademicTopic } = require("../references/plan-topics");

// Full-draft chunk planning: which template keys group into which generation
// chunk, in what order, and how large each chunk's token budget is. Pure
// functions over the template structure — no LLM, no DB.

const CHUNK_NAMES = {
  METADATA: "metadata",
  OUTCOMES: "outcomes",
  LEARNING_PLAN: "learning_plan",
  OUTLINE: "course_outline",
  ASSESSMENT: "assessment",
  REFERENCES: "references",
};

/**
 * Group template keys into generation chunks: metadata, outcomes,
 * learning_plan, course_outline, assessment — plus a references chunk appended last (it runs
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
  const entries = [...(structure?.variables ?? []), ...(structure?.loops ?? [])];
  const confirmedEntries = entries.filter(entry => allKeys.includes(entry.name));
  for (const entry of confirmedEntries) {
    if (!entry.semantic?.confirmed) {
      throw new AppError(`Analyze and save semantic mappings for '${entry.label || entry.name}' before generating a syllabus.`, 422);
    }
  }
  const chunks = [];

  for (const entry of confirmedEntries) {
    const role = entry.semantic.role;
    const name = entry.resourceContent === "tools" && variableNames.has(entry.name) ? CHUNK_NAMES.METADATA
      : role === "references" ? CHUNK_NAMES.REFERENCES
      : role === "learning_plan" ? CHUNK_NAMES.LEARNING_PLAN
      : role === "course_outline" ? CHUNK_NAMES.OUTLINE
      : ["course_outcomes", "course_requirements", "program_outcomes", "program_indicators", "curriculum_matrix", "alignment"].includes(role) ? CHUNK_NAMES.OUTCOMES
      : ["generic", "course_description"].includes(role) && variableNames.has(entry.name) ? CHUNK_NAMES.METADATA
      : CHUNK_NAMES.ASSESSMENT;
    const chunk = chunks.find(candidate => candidate.name === name);
    if (chunk) chunk.keys.push(entry.name);
    else chunks.push({ name, keys: [entry.name] });
  }
  const order = Object.values(CHUNK_NAMES);
  return chunks.filter((chunk) => chunk.keys.length > 0).sort((left, right) => order.indexOf(left.name) - order.indexOf(right.name));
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
  const entries = [...(structure?.variables ?? []), ...(structure?.loops ?? [])];
  const isRubricChunk = entries.some(entry => keys.includes(entry.name) && entry.semantic?.confirmed && entry.semantic.role === "rubric");
  const rubricBonus = isRubricChunk ? 3000 : 0;
  const estimated = base + keys.length * perKey + rubricBonus;
  if (isRubricChunk) return Math.max(estimated, 6000);
  return estimated;
}

/** Collect topics through saved section and column roles. */
function collectPlanTopics(accumulatedContext, structure) {
  const loopEntries = Object.entries(accumulatedContext ?? {}).filter(
    ([, value]) => Array.isArray(value) && value.length > 0 && value.every((row) => row && typeof row === "object"),
  );
  const planLoops = loopEntries.filter(
    ([loopName]) => {
      const loop = structure?.loops?.find(entry => entry.name === loopName);
      return loop?.semantic?.confirmed === true && loop.semantic.role === "learning_plan" && Boolean(learningPlanColumnRoles(loop).topicField);
    },
  );
  const topics = [];
  const seenTexts = new Set();
  for (const [loopName, rows] of planLoops) {
    const loop = structure?.loops?.find(entry => entry.name === loopName);
    const { topicField, careWeekField } = learningPlanColumnRoles(loop);
    for (const row of rows) {
      const text = String(row[topicField] ?? "").trim();
      const rowType = careWeekField ? row[careWeekField] ?? null : null;
      const key = `${String(rowType)}\u0000${text}`;
      if (text && !seenTexts.has(key)) {
        seenTexts.add(key);
        topics.push({ text, rowType });
      }
    }
  }
  return topics.length > 0 ? topics : null;
}

/**
 * Outcome statements from the generated course-outcomes chunk, as capped topic
 * lines for the catalog-search gate and relevance-filter authority. Loops are
 * selected by their declared semantic role (never by loop name); rows come
 * from the accumulated context of the same generation, which has produced the
 * outcomes chunk before scheduled_blocks runs. Returns [] when no outcome loop
 * has run or produced no usable rows — an empty list must not change behavior.
 * @param {object} accumulatedContext - generated-so-far chunk results
 * @param {object} structure - template structure
 * @returns {string[]}
 */
function collectOutcomeTopicLines(accumulatedContext, structure) {
  const lines = [];
  for (const loop of structure?.loops ?? []) {
    if (loop?.semantic?.confirmed !== true || loop?.semantic?.role !== "course_outcomes") continue;
    const rows = accumulatedContext?.[loop.name];
    if (!Array.isArray(rows)) continue;
    const fields = Array.isArray(loop.fields) ? loop.fields : [];
    // The statement column is whatever the template declares (name returned by
    // fieldByMeaning), with the same fallbacks the proposal delta checks use.
    const statementField = fieldByMeaning(fields, "course_outcome")
      ?? (fields.find((field) => field?.semantic?.role === "course_outcome") ?? {}).name
      ?? (fields.find((field) => /outcome|description/i.test(`${field?.name ?? ""} ${field?.label ?? ""}`)) ?? {}).name;
    if (!statementField) continue;
    const codeField = fieldByMeaning(fields, "outcome_code")
      ?? (fields.find((field) => field?.semantic?.role === "outcome_code") ?? {}).name
      ?? null;
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const statement = String(row[statementField] ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
      if (!statement) continue;
      const code = codeField ? String(row[codeField] ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() : "";
      lines.push(code ? `${code}: ${statement}` : statement);
    }
  }
  return capTopicLines(lines);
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
function deriveTopicQueries(accumulatedContext, structure, topics = collectPlanTopics(accumulatedContext, structure)) {
  const MAX_TOPIC_QUERIES = 5;
  const allTopics = topics;
  if (!allTopics) return null;
  // Only academic topics make useful queries — institutional rows pollute
  // the pool (see isInstitutionalTopic above).
  const academicTopics = allTopics.filter((topic) => isAcademicTopic(topic.text, topic.rowType)).map((topic) => topic.text);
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
  collectOutcomeTopicLines,
  deriveTopicQueries,
};
