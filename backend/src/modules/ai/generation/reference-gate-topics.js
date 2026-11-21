"use strict";

// Anchored weekly topic lines for the catalog subject gate (§77 D).
//
// `createLookupBookTool`'s subject gate starts with only title/code/description.
// On a no-selection, week-scoped reference add the course description never
// names the target week's topic ("needs assessment user requirements evaluation
// criteria" scored 0.3429 against description alone and was rejected at the
// unchanged 0.35 floor). The same line scored 0.6478 when the resolved learning-
// plan row text was in the gate set. These are the exact row lines the evidence
// planner reads, anchored to the course first so a stale/injected off-course
// topic cannot carry a query through the gate. No threshold is lowered and no
// unanchored text is added.
//
// Shared by ai.service.js (full/chunked path), update-run.js (v2 bounded path)
// and operation-run.js (v3 bounded path - the production path for this add).

const { collectPlanTopics } = require("./chunk-planner");
const { anchoredTopicTexts } = require("../references");

/**
 * @param {object} contents - syllabus contents holding the learning-plan loop
 * @param {object} structure - template structure with semantic column roles
 * @param {{title?: string, courseCode?: string, description?: string}} course
 * @param {string|null} [description] - effective course description override
 * @returns {Promise<string[]>} anchored topic lines, [] on any resolution failure
 */
async function referenceGateTopicLines(contents, structure, course, description = null) {
  try {
    const texts = (collectPlanTopics(contents, structure) ?? []).map(topic => topic.text);
    return await anchoredTopicTexts(texts, {
      title: course?.title ?? null,
      code: course?.courseCode ?? null,
      description: description ?? course?.description ?? null,
    });
  } catch (_) {
    // The gate must never block a run because topic collection failed.
    return [];
  }
}

module.exports = { referenceGateTopicLines };
