"use strict";

// Instruction classifier for the user-facing optimization field. Detects
// instructions that appear to be for a DIFFERENT subject than the course
// being generated, and returns them as flags. The caller decides what to do
// with a flag — the production path records a warning event and proceeds:
// the generation-time defenses (subject gate, search floor, repair
// relevance floor, honest-empty backstops) are the load-bearing walls, and a
// misread here must never block a legitimate optimization outright
// (QA-measured false positives: a grading instruction at 0.09 similarity, a
// calculus course asking for "Stewart's Calculus"). The flags also feed the
// system prompt, which tells the model to ignore subject-switching asks.
//
// Three tiers, deliberately conservative:
//
//   Tier 1 — subject-lexicon collision: the instruction names a DIFFERENT
//   subject's vocabulary (calculus/derivatives, organic chemistry, …) and
//   none of those terms appear in the course context. Deterministic and
//   explainable, but scoped to the lexicon's subjects — a fast path, not the
//   general defense.
//
//   Tier 2 — embedding distance vs the course text (LONG, content-targeting
//   instructions only): far from the course means about something else.
//
//   Tier 2b — embedding distance vs the course's own topic lines (max over
//   lines): separates academic-prose off-course asks that share generic
//   vocabulary with the description but none of the course's actual topics.
//
// Non-content instructions (tone, grading, formatting) skip the embedding
// tiers entirely: they are about presentation, not subject, and their
// similarity to the course text carries no signal (rumble-measured: a
// legitimate grading instruction scores 0.09 vs the course blob).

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

// Tier 2 thresholds from measurement (cosine, course-context basis): legit
// long content instructions >=0.32 vs topic lines; off-course far-subject
// asks 0.18-0.22. The 0.10 blob floor catches only extreme distance; 2b's
// 0.25 topic floor is the separating signal.
const TIER2_MIN_WORDS = 12;
const TIER2_MAX_SIMILARITY = 0.10;

// Tier 2b floor — max similarity of the instruction to any of the course's
// own topic lines. Rumble-measured: off-course long instructions 0.18-0.22,
// legitimate optimization instructions 0.32-0.41, vague-but-legitimate 0.08
// (vagueness is protected by the word-count gate, not this floor — short
// instructions never reach tier 2 at all).
const TIER2B_MIN_TOPIC_SIMILARITY = 0.25;

// Content-targeting scope for the embedding tiers: only instructions that
// aim at course CONTENT can "switch subjects". Tone/grading/formatting
// instructions are about presentation and skip both tiers.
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
 * Classify an optimization instruction against the course being generated.
 * Non-blocking: returns flags the caller records/uses; never throws for a
 * classification, and an embedding outage degrades to tier-1 only.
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
  // In-course vocabulary excuse: a term does not count when the course
  // context carries it. Exact phrase first; for MULTI-WORD terms also any
  // DISTINCTIVE word (≥7 chars — the same bar as the flag rule), because
  // the course's subject word can appear inside a longer lexicon phrase
  // (QA-measured false positives: "Stewart's Calculus" flagged on a real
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
      return {
        offCourse: true,
        tier: 1,
        message: `This instruction appears to be for a ${lexicon.subject} course, but the syllabus being generated is "${courseContext?.title ?? "the selected course"}" (words: ${JSON.stringify(hits.slice(0, 3))}). Generating for the course's own subject instead.`,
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
        message: `This instruction does not appear related to "${courseContext?.title ?? "the selected course"}" (relevance ${similarity.toFixed(2)}). Generating for the course's own subject instead.`,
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
          message: `This instruction does not match any topic of "${courseContext?.title ?? "the selected course"}" (best topic relevance ${bestTopic.toFixed(2)}). Generating for the course's own subject instead.`,
        };
      }
    }
  } catch (err) {
    // Classification must never block generation on its own infra failure —
    // embeddings down means tiers 2/2b are skipped, tier 1 still applies.
    console.warn("[ai/instruction-guard] embedding check skipped:", err?.message);
  }
  return empty;
}

/**
 * Back-compat blocking wrapper over the classifier. Kept for callers that
 * need the old hard-reject semantics (none in production since the demote
 * — left for tests and future opt-in paths).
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
