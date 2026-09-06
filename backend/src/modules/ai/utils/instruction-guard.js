"use strict";

// Deterministic pre-LLM instruction guard for the user-facing optimization
// field. The cheapest token is the one never sent: an obviously off-course
// instruction (the accidental paste — "create the references for calculus"
// into Intro to Computing) must be rejected before any model call, with an
// actionable message, instead of being obeyed and contaminating the draft.
//
// Two tiers, deliberately conservative — a false positive on a legitimate
// optimization is worse than a leak (the verifier layers still catch leaks
// later; a rejected legit instruction blocks a user outright):
//
//   Tier 1 — subject-lexicon collision (hard reject): the instruction names
//   a DIFFERENT subject's vocabulary (calculus/derivatives/integrals,
//   organic chemistry, …) and none of those terms appear in the course
//   context. Deterministic, explainable, zero false positives on legitimate
//   optimization language (measured: control instructions share the
//   course's own vocabulary and never trip it).
//
//   Tier 2 — embedding distance (hard reject, LONG instructions only): a
//   substantial instruction (>12 words) whose embedding is far from the
//   course context (<0.10 cosine; measured legit instructions ≥0.18) is
//   about something else. Short instructions skip this tier: "make it more
//   concise" scores 0.08 — vague-but-legitimate, and vagueness must never
//   be punished.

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

// Tier 2 thresholds from measurement (cosine, MiniLM, course-context basis):
// legit long instructions ≥0.18; off-course long instructions ≤0.18 with
// chemistry at 0.09. The reject floor sits well below every measured
// legitimate value.
const TIER2_MIN_WORDS = 12;
const TIER2_MAX_SIMILARITY = 0.10;

// Tier 2b floor — max similarity of the instruction to any of the course's
// own topic lines. Rumble-measured: off-course long instructions 0.18-0.22,
// legitimate optimization instructions 0.32-0.41, vague-but-legitimate 0.08
// (vagueness is protected by the word-count gate, not this floor — short
// instructions never reach tier 2 at all).
const TIER2B_MIN_TOPIC_SIMILARITY = 0.25;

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
 * Reject an off-course user instruction before any LLM tokens are spent.
 * Throws an AppError with an actionable message when the instruction is
 * clearly about a different subject; returns silently otherwise.
 * @param {string} instruction - the user's optimization instruction
 * @param {{title?: string|null, description?: string|null, code?: string|null}} courseContext
 * @returns {Promise<void>} resolves when the instruction is acceptable
 * @throws {AppError} 400 — instruction is for a different subject
 */
async function rejectOffCourseInstruction(instruction, courseContext) {
  const text = String(instruction ?? "").trim();
  if (text.length < 3) return;
  const courseText = lowercase(
    `${courseContext?.title ?? ""} ${courseContext?.code ?? ""} ${courseContext?.description ?? ""}`,
  );

  // Tier 1 — subject-lexicon collision. A single DISTINCTIVE hit (≥7
  // chars — "calculus", "microbiology") is unambiguous in the wrong course;
  // short terms never reach that length inside these lexicons, so the rule
  // cannot fire on generic optimization language.
  //
  // In-course vocabulary excuse: a term does not count when the course
  // context carries it. Exact phrase first; for MULTI-WORD terms also any
  // DISTINCTIVE word (≥7 chars — the same bar as the reject rule), because
  // the course's subject word can appear inside a longer lexicon phrase
  // (QA-measured false positives: "Stewart's Calculus" rejected on a real
  // calculus course, "nursing textbook" on a real nursing course — the
  // subject word was in-course, the full phrase was not). Short words (e.g.
  // "care" in a CARE-week institution) never excuse: they are not
  // distinctive, so "nursing care" stays a hit on a computing course.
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
      const { AppError } = require("../../../shared/utils/AppError");
      throw new AppError(
        `This instruction appears to be for a ${lexicon.subject} course, but the syllabus being generated is "${courseContext?.title ?? "the selected course"}". Remove the ${JSON.stringify(hits.slice(0, 3))} wording, or generate a syllabus for the correct course. Instructions must refine THIS course's syllabus (topic focus, references emphasis, tone) — they cannot switch subjects.`,
        400,
      );
    }
  }

  // Tier 2 — embedding distance, long instructions only. Scoped the same
  // way as tier 2b: only instructions that aim at course CONTENT (topics,
  // readings, references, weekly plan) can "switch subjects"; tone, grading,
  // and formatting instructions are about presentation, not subject, and
  // must not be punished for low similarity to the course text
  // (rumble-measured: a legitimate grading instruction scores 0.09 vs the
  // course blob — below the 0.10 floor — while being perfectly in-scope).
  const wordCount = text.split(/\s+/).length;
  if (wordCount < TIER2_MIN_WORDS) return;
  const targetsContent = /\b(topics?|readings?|references?|materials?|weekly plan|content areas?|subjects?)\b/i.test(text);
  if (!targetsContent) return;
  try {
    const [instructionVector, courseVector] = await Promise.all([
      embedOne(text),
      embedOne(courseText || "course syllabus"),
    ]);
    const similarity = cosine(instructionVector, courseVector);
    if (similarity < TIER2_MAX_SIMILARITY) {
      const { AppError } = require("../../../shared/utils/AppError");
      throw new AppError(
        `This instruction does not appear related to "${courseContext?.title ?? "the selected course"}" (relevance ${similarity.toFixed(2)}). It will not be applied. Instructions must refine THIS course's syllabus — topic focus, references emphasis, tone, or grading — not replace its subject.`,
        400,
      );
    }
    // Tier 2b — max similarity to the course's own topic lines. Topic lines
    // separate CONTENT-targeting off-course asks better than the description:
    // a far-subject instruction shares only generic academic vocabulary with
    // the description but none of the course's actual topics. Scope: only
    // instructions that aim at course CONTENT (topics, readings, references,
    // weekly plan) — a tone/grading/formatting optimization is not about
    // subject at all and must never be punished for not matching a topic
    // (rumble-measured: a legitimate grading instruction scores 0.23 vs
    // topic lines, only 0.05 above a philosophy subject-switch — the bands
    // overlap unless the scope rule excludes non-content instructions).
    const topicLines = (courseContext?.topicLines ?? []).filter(Boolean);
    const targetsContent = /\b(topics?|readings?|references?|materials?|weekly plan|content areas?|subjects?)\b/i.test(text);
    if (topicLines.length > 0 && targetsContent) {
      const topicVectors = await Promise.all(topicLines.map((line) => embedOne(String(line).slice(0, 200))));
      const bestTopic = Math.max(...topicVectors.map((vector) => cosine(instructionVector, vector)));
      if (bestTopic < TIER2B_MIN_TOPIC_SIMILARITY) {
        const { AppError } = require("../../../shared/utils/AppError");
        throw new AppError(
          `This instruction does not match any topic of "${courseContext?.title ?? "the selected course"}" (best topic relevance ${bestTopic.toFixed(2)}). It will not be applied. Instructions must refine THIS course's syllabus — topic focus, references emphasis, tone, or grading — not switch subjects.`,
          400,
        );
      }
    }
  } catch (err) {
    // The guard must never BLOCK generation on its own infra failure —
    // embeddings down means Tier 2 is skipped, Tier 1 still applies.
    if (err?.statusCode === 400 || err?.status === 400 || err instanceof Error && /appears to be for a|does not appear (related|to match)/i.test(err.message)) throw err;
    console.warn("[ai/instruction-guard] embedding check skipped:", err?.message);
  }
}

module.exports = {
  rejectOffCourseInstruction,
};
