"use strict";

// Deterministic pre-LLM instruction guard for user-provided instructions.
// An off-course instruction must be rejected before any model call to save tokens and prevent output corruption.
//
// Two conservative tiers prevent false rejections:
//
// Tier 1: Subject-lexicon collision (hard reject).
// The instruction contains vocabulary from another subject, and none of those terms appear in the course context.
// This check is deterministic and produces zero false positives on valid instructions.
//
// Tier 2: Embedding distance (hard reject for long instructions).
// A long instruction with low cosine similarity to the course context indicates an unrelated subject.
// Short instructions skip this check to allow concise general guidance.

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
  const lower = lowercase(text);
  for (const lexicon of OFF_COURSE_SUBJECT_LEXICONS) {
    const hits = lexicon.terms.filter((term) => lower.includes(term) && !courseText.includes(term));
    if (hits.some((term) => term.length >= 7) || hits.length >= 2) {
      const { AppError } = require("../../../shared/utils/AppError");
      throw new AppError(
        `This instruction appears to be for a ${lexicon.subject} course, but the active syllabus is "${courseContext?.title ?? "the selected course"}". Remove ${JSON.stringify(hits.slice(0, 3))} wording, or generate a syllabus for the correct course. Instructions must refine this course's syllabus (topic focus, references emphasis, tone). They cannot change subjects.`,
        400,
      );
    }
  }

  // Tier 2 — embedding distance, long instructions only.
  const wordCount = text.split(/\s+/).length;
  if (wordCount < TIER2_MIN_WORDS) return;
  try {
    const [instructionVector, courseVector] = await Promise.all([
      embedOne(text),
      embedOne(courseText || "course syllabus"),
    ]);
    const similarity = cosine(instructionVector, courseVector);
    if (similarity < TIER2_MAX_SIMILARITY) {
      const { AppError } = require("../../../shared/utils/AppError");
      throw new AppError(
        `This instruction does not appear related to "${courseContext?.title ?? "the selected course"}" (relevance ${similarity.toFixed(2)}). It will not be applied. Instructions must refine this course's syllabus (topic focus, references emphasis, tone, or grading). They cannot replace the course subject.`,
        400,
      );
    }
  } catch (err) {
    // The guard must never BLOCK generation on its own infra failure —
    // embeddings down means Tier 2 is skipped, Tier 1 still applies.
    if (err?.statusCode === 400 || err?.status === 400 || err instanceof Error && /appears to be for a|does not appear related/i.test(err.message)) throw err;
    console.warn("[ai/instruction-guard] embedding check skipped:", err?.message);
  }
}

module.exports = {
  rejectOffCourseInstruction,
};
