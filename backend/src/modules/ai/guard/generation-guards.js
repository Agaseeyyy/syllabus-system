"use strict";

// Input-defense pipeline for generation requests: deterministic subject-gate
// classification, LLM relevance judging, and the advisory course-description
// conflict flag. Extracted verbatim from runSyllabusSuggestion.

const { AppError } = require("../../../shared/utils/AppError");
const { classifyInstruction } = require("./instruction-guard");
const { classifyPromptRelevance } = require("./prompt-relevance");

/**
 * Run the full guard sequence for a generation request.
 * - Rejects off-course instructions (hard gate, 400 + guard_rejected event).
 * - Rejects not-relevant/invalid instructions via the LLM judge (fail-open).
 * - Flags conflicting instructions inside the course description (advisory).
 * @param {object} p
 * @param {object} p.course course row (title, courseCode)
 * @param {string} p.effectiveCourseDescription
 * @param {string|null} p.instruction user instruction (may be empty)
 * @param {Array|null} p.gateTopicLines anchored outline topic lines for tier 2b
 * @param {Function|null} p.onEvent event sink
 * @returns {object|null} guardFlag — set when the course description itself
 *   carries off-course text (advisory; the prompt neutralizes it).
 */
async function runGenerationGuards({ course, effectiveCourseDescription, instruction, gateTopicLines, onEvent, anchoredTextEdit = false, scopedContentEdit = false, selectedContent = null, signal }) {
  signal?.throwIfAborted();
  let classification = null;
  try {
    // Editorial edits can have low topic similarity. They still pass the LLM
    // relevance judge below; section targeting and preservation are separate.
    classification = await classifyInstruction(anchoredTextEdit || scopedContentEdit ? null : instruction, {
      title: course?.title,
      code: course?.courseCode,
      description: effectiveCourseDescription,
      // No draft outline exists before generation starts: topic lines come
      // from existing outline rows. Without them, tier 2b stays inactive.
      topicLines: gateTopicLines,
    });
  } catch (guardError) {
    signal?.throwIfAborted();
    console.warn("[ai/instruction-guard] classification failed:", guardError?.message);
  }
  let semanticallyRelevant = false;

  // LLM pre-classification closes the remaining gap: short (<12 words)
  // off-course prompts with no lexicon term (measured: "create the
  // references for cybersecurity" on Intro to Computing) have embedding
  // bands that overlap valid vague prompts. A one-shot judge call blocks
  // them first. Fail-open: relay errors never block faculty.
  if (!anchoredTextEdit && String(instruction ?? "").trim()) {
    const relevance = await classifyPromptRelevance({
      ...(signal ? { signal } : {}),
      instruction,
      selectedContent: scopedContentEdit ? selectedContent : null,
      existingTopics: gateTopicLines,
      course: {
        title: course?.title,
        code: course?.courseCode,
        description: effectiveCourseDescription,
      },
    });
    semanticallyRelevant = relevance.evaluated && relevance.verdict === "relevant";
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

  if (classification?.offCourse && !semanticallyRelevant) {
    try {
      onEvent?.("guard_rejected", classification.message);
    } catch (_) {}
    console.warn(`[ai/instruction-guard] rejected (tier ${classification.tier}) off-course instruction: "${String(instruction).slice(0, 120)}"`);
    throw new AppError(classification.message, 400);
  }

  // Instructors can edit the course description; unchecked text once let
  // injected prompts bypass all tiers (QA finding). Stored course data is
  // not a per-run prompt, so a conflict stays advisory: flag it and let the
  // CONFLICT NOTICE prompt neutralize it.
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
    signal?.throwIfAborted();
    console.warn("[ai/instruction-guard] description classification failed:", descriptionGuardError?.message);
  }
  signal?.throwIfAborted();
  return guardFlag;
}

module.exports = {
  runGenerationGuards,
};
