"use strict";

// Classify instructions in the user optimization field.
// The classifier identifies instructions that specify a different subject
// from the course and flags them.
// Callers choose how to handle flags.
// Production rejects off-course instructions before generation starts
// (guard_rejected event + 400) so the user can realign the prompt. The
// system generates nothing for a mismatched subject.
// Generation defenses (subject gate, search floor, repair relevance floor,
// and empty-catalog backstops) remain as defense in depth.
// A classifier false positive now blocks a valid user instruction. That is
// the accepted trade-off of the hard gate. QA measured these false positives:
// a grading instruction at 0.09 similarity, and "Stewart's Calculus" on a real
// calculus course. The tracking suite is scripts/tmp-qa-spike-false-positives.js.
//
// Three conservative tiers:
//
//   Tier 1: Subject-lexicon collision.
//   The instruction contains vocabulary from a different subject,
//   and none of those terms appear in the course context.
//   This check is deterministic and fast for configured subjects.
//
//   Tier 2: Embedding distance against course text (long content instructions only).
//   Low similarity to course text indicates an unrelated subject.
//
//   Tier 2b: Embedding distance against course topic lines (maximum over lines).
//   This tier identifies academic prompts that share generic words with
//   the description but do not match course topics.
//
// Non-content instructions (tone, grading, formatting) skip embedding tiers.
// They address presentation rather than subject matter.
// Similarity to course text provides no useful signal for these instructions
// (rumble-measured: a valid grading instruction scored 0.09 against course text).

const { embedOne } = require("../../book-lookup");

// Subject lexicons: distinctive vocabulary that belongs to OTHER subjects.
// A term only counts when absent from the course's own context — a
// statistics-heavy course description legitimately matches "probability".
const OFF_COURSE_SUBJECT_LEXICONS = [
  {
    subject: "mathematics (calculus, analysis)",
    terms: ["calculus", "derivative", "differentiation", "integral", "integration by parts", "limits and continuity", "infinite series", "multivariable", "stewart's calculus", "thomas' calculus", "linear algebra", "differential equation"],
  },
  {
    subject: "chemistry",
    terms: ["organic chemistry", "inorganic chemistry", "chemistry laboratory", "titration", "stoichiometry", "periodic table", "chemical reaction", "lab manual", "molecular bond"],
  },
  {
    subject: "biology / medicine",
    terms: ["cell biology", "anatomy", "physiology", "pathophysiology", "nursing care", "clinical rotation", "microbiology", "dissection", "nursing textbook"],
  },
  {
    subject: "hospitality / culinary",
    terms: ["culinary", "hospitality management", "food and beverage", "culinary arts", "cooking methods", "knife skills", "plating techniques", "menu planning", "housekeeping operations"],
  },
  {
    subject: "law / jurisprudence",
    terms: ["jurisprudence", "penal code", "civil code", "legal precedent", "bar examination", "constitutional law"],
  },
  {
    subject: "accounting / business administration",
    terms: ["double-entry bookkeeping", "debit and credit", "financial statement analysis", "generally accepted accounting principles", "gaap", "auditing standards"],
  },
  {
    subject: "education / pedagogy",
    terms: ["lesson plan demonstration", "teaching practicum", "classroom observation", "rubric for student teachers"],
  },
];

// Tier 2 thresholds from measurement (cosine similarity against course context).
// Valid long content instructions score >=0.32 against topic lines.
// Off-course requests score 0.18-0.22.
// The 0.10 similarity floor catches extreme distance.
// The tier-2b 0.25 topic floor provides the primary separation.
const TIER2_MIN_WORDS = 12;
const TIER2_MAX_SIMILARITY = 0.10;

// Tier-2b floor: maximum similarity of the instruction to any course topic line.
// Rumble-measured: off-course long instructions score 0.18-0.22.
// Valid optimization instructions score 0.32-0.41.
// Vague valid instructions score 0.08.
// The word-count threshold protects short instructions from tier 2.
const TIER2B_MIN_TOPIC_SIMILARITY = 0.25;

// Content-targeting scope for embedding tiers.
// Only instructions that modify course content can switch subjects.
// Tone, grading, and formatting instructions address presentation and skip both tiers.
const TARGETS_CONTENT_PATTERN = /\b(topics?|readings?|references?|materials?|weekly plan|content areas?|subjects?)\b/i;

function cosine(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB) || 1);
}

function lowercase(text) {
  return String(text ?? "").toLowerCase();
}

/**
 * Classify an optimization instruction against the course for this run.
 * Non-blocking. The function returns a flag object. It never throws for a
 * classification result. An embedding outage degrades the check to tier 1.
 * Callers decide how to handle a flag. The service hard-rejects
 * off-course instructions (see ai.service.js).
 * @param {string} instruction - the user's optimization instruction
 * @param {{title?: string|null, description?: string|null, code?: string|null, topicLines?: string[]}} courseContext
 * @returns {Promise<{offCourse: boolean, tier: 1|2|2b|null, message: string}>}
 *   offCourse false (tier null) when the instruction looks in-scope
 */
async function classifyInstruction(instruction, courseContext) {
  const text = String(instruction ?? "").trim();
  const empty = { offCourse: false, tier: null, message: "" };
  if (text.length < 3) return empty;
  const courseText = lowercase(
    `${courseContext?.title ?? ""} ${courseContext?.code ?? ""} ${courseContext?.description ?? ""}`,
  );

  // Tier 1 — subject-lexicon collision. A single DISTINCTIVE hit (≥7
  // chars — "calculus", "microbiology") is unambiguous in the wrong course;
  // short terms never reach that length inside these lexicons, so the rule
  // cannot fire on generic optimization language.
  //
  // Ignore terms found in the course context.
  // Check the exact phrase first.
  // For multi-word terms, check for any distinctive word (7 or more characters).
  // The course subject word can appear inside a longer lexicon phrase
  // (QA-measured false positives: "Stewart's Calculus" on a calculus course,
  // and "nursing textbook" on a nursing course).
  // Short words (such as "care" in an institution with CARE weeks) do not excuse matches.
  // They are not distinctive, so "nursing care" remains flagged in a computing course.
  const lower = lowercase(text);
  for (const lexicon of OFF_COURSE_SUBJECT_LEXICONS) {
    const hits = lexicon.terms.filter((term) => {
      if (!lower.includes(term)) return false;
      if (courseText.includes(term)) return false;
      const words = term.split(/[^a-z0-9']+/).filter(Boolean);
      if (words.length < 2) return true;
      const distinctive = words.filter((word) => word.length >= 7);
      return !distinctive.some((word) => courseText.includes(word));
    });
    if (hits.some((term) => term.length >= 7) || hits.length >= 2) {
      return {
        offCourse: true,
        tier: 1,
        message: `This instruction appears to target a ${lexicon.subject} course, but the syllabus is for "${courseContext?.title ?? "the selected course"}" (matched terms: ${JSON.stringify(hits.slice(0, 3))}). Align the instruction with the course subject. Then generate again.`,
      };
    }
  }

  // Tier 2 — embedding distance vs course text, then 2b vs topic lines.
  // Long, content-targeting instructions only (see scope note above).
  const wordCount = text.split(/\s+/).length;
  if (wordCount < TIER2_MIN_WORDS) return empty;
  if (!TARGETS_CONTENT_PATTERN.test(text)) return empty;
  try {
    const [instructionVector, courseVector] = await Promise.all([
      embedOne(text),
      embedOne(courseText || "course syllabus"),
    ]);
    const similarity = cosine(instructionVector, courseVector);
    if (similarity < TIER2_MAX_SIMILARITY) {
      return {
        offCourse: true,
        tier: 2,
        message: `This instruction does not appear related to "${courseContext?.title ?? "the selected course"}" (relevance ${similarity.toFixed(2)}). Align the instruction with the course subject. Then generate again.`,
      };
    }
    // Tier 2b — max similarity to the course's own topic lines.
    const topicLines = (courseContext?.topicLines ?? []).filter(Boolean);
    if (topicLines.length > 0) {
      const topicVectors = await Promise.all(topicLines.map((line) => embedOne(String(line).slice(0, 200))));
      const bestTopic = Math.max(...topicVectors.map((vector) => cosine(instructionVector, vector)));
      if (bestTopic < TIER2B_MIN_TOPIC_SIMILARITY) {
        return {
          offCourse: true,
          tier: "2b",
          message: `This instruction does not match any topic in "${courseContext?.title ?? "the selected course"}" (best topic relevance ${bestTopic.toFixed(2)}). Align the instruction with the course subject. Then generate again.`,
        };
      }
    }
  } catch (err) {
    // Classification failures must not block generation.
    // If embedding generation fails, skip tiers 2 and 2b while tier 1 remains active.
    console.warn("[ai/instruction-guard] embedding check skipped:", err?.message);
  }
  return empty;
}

/**
 * Backward-compatible blocking wrapper for the classifier.
 * Preserved for callers that require hard-rejection behavior
 * (used by test suites and optional workflows).
 * @param {string} instruction
 * @param {object} courseContext
 * @returns {Promise<void>}
 * @throws {AppError} 400 when the classifier flags the instruction
 */
async function rejectOffCourseInstruction(instruction, courseContext) {
  const flag = await classifyInstruction(instruction, courseContext);
  if (!flag.offCourse) return;
  const { AppError } = require("../../../shared/utils/AppError");
  throw new AppError(flag.message, 400);
}

module.exports = {
  classifyInstruction,
  rejectOffCourseInstruction,
};
