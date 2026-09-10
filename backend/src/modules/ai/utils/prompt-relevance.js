"use strict";

// LLM-based relevance pre-classification for user optimization prompts.
//
// The deterministic classifier cannot catch every off-course prompt. Short
// prompts (under 12 words) with no lexicon term are the gap. Their similarity
// scores overlap with the scores of valid vague prompts. Measured 2026-09-10:
// "make the topics more engaging" scores -0.045 course similarity, and an
// off-course astronomy prompt scores 0.118. No threshold separates the two
// groups. A one-shot LLM judge evaluates subject relevance instead, before
// any generation work runs.
//
// Failure policy is fail-open. Relay errors, timeouts, and unparseable output
// return evaluated:false, and generation proceeds. Infrastructure flakiness
// must never block faculty. The deterministic tiers plus runtime floors
// remain as defense in depth.

const { generateText } = require("ai");
const { getVercelModel } = require("../../../shared/lib/llm-client");
const { isTransientProviderError, sleep } = require("./retry");

const RELEVANCE_TIMEOUT_MS = Number(process.env.AI_RELEVANCE_TIMEOUT_MS) || 30_000;
// The relay rejects well-formed calls outright at busy times (measured:
// Chinese-language "fixed provider unavailable" bodies in ~1s). One extra
// attempt recovers most of those. Abort and timeout errors are NOT retried.
// Worst-case added latency stays near one judge round-trip.
const RELEVANCE_ATTEMPTS = 2;
// Single short backoff between the two attempts. The retried failure mode is
// a fast relay rejection, not congestion queueing.
const RELEVANCE_RETRY_DELAY_MS = 1500;

const RELEVANCE_SYSTEM_PROMPT = [
  "You are a relevance gate for a syllabus generation system.",
  "You get the course title, the course code, the course description, and one instruction from the user.",
  "Decide if the instruction stays within the subject scope of this specific course.",
  "",
  "Rules:",
  "- An instruction about teaching approach, format, pacing, assessment style, grading, clarity, or length is always relevant.",
  "- An instruction that names topics from the course description is relevant.",
  "- Flag an instruction whose subject belongs to a different course.",
  "- A subfield of the same broad discipline can still belong to a different course. Flag it.",
  "- Example: the instruction 'create the references for cybersecurity' for an 'Introduction to Computing' course.",
  "  Cybersecurity is a separate course in the curriculum. It is not part of this course. Flag it.",
  "- Judge against the scope of the course description. Do not judge from the discipline name only.",
  "- Do not judge if the instruction is a good idea. Judge only the subject scope.",
  "",
  'Respond with only a JSON object: {"offSubject": true or false, "reason": "<one short sentence>"}',
].join("\n");

/**
 * Judge whether a user instruction targets a different subject than the course.
 * Never throws: any failure degrades to evaluated:false (fail-open).
 * @param {{instruction: string, course: {title?: string|null, code?: string|null, description?: string|null}}} params
 * @returns {Promise<{evaluated: boolean, offSubject: boolean, reason: string}>}
 */
async function classifyPromptRelevance({ instruction, course }) {
  const text = String(instruction ?? "").trim();
  if (text.length < 3) {
    return { evaluated: false, offSubject: false, reason: "empty instruction" };
  }
  const title = course?.title ?? "the course";
  const code = course?.code ? ` (${course.code})` : "";
  const description = String(course?.description ?? "").slice(0, 600) || "(none provided)";
  const prompt = [
    `Course: ${title}${code}`,
    `Course description: ${description}`,
    "",
    `User instruction: ${text.slice(0, 500)}`,
    "",
    "Is this instruction about a different subject than the course? Respond with JSON only.",
  ].join("\n");
  let lastError = null;
  for (let attempt = 0; attempt < RELEVANCE_ATTEMPTS; attempt += 1) {
    try {
      const result = await generateText({
        model: getVercelModel({
          extraBody: { thinking: { type: "disabled" }, reasoning_effort: "low" },
        }),
        system: RELEVANCE_SYSTEM_PROMPT,
        prompt,
        temperature: 0.0,
        maxTokens: 300,
        abortSignal: AbortSignal.timeout(RELEVANCE_TIMEOUT_MS),
      });
      const raw = result.text || "";
      const firstBrace = raw.indexOf("{");
      const lastBrace = raw.lastIndexOf("}");
      if (firstBrace === -1 || lastBrace === -1) {
        return { evaluated: false, offSubject: false, reason: "unparseable judge output" };
      }
      const parsed = JSON.parse(raw.substring(firstBrace, lastBrace + 1));
      return {
        evaluated: true,
        offSubject: parsed?.offSubject === true,
        reason: String(parsed?.reason ?? "").slice(0, 200),
      };
    } catch (err) {
      lastError = err;
      const isAbort = err?.name === "AbortError" || /abort/i.test(String(err?.message ?? ""));
      // Retry only fast transient relay rejections (busy/unavailable/5xx).
      // Aborts and timeouts are terminal: retrying would double the wait.
      if (isAbort || !isTransientProviderError(err) || attempt === RELEVANCE_ATTEMPTS - 1) break;
      await sleep(RELEVANCE_RETRY_DELAY_MS);
    }
  }
  return {
    evaluated: false,
    offSubject: false,
    reason: `judge error: ${lastError?.message?.slice(0, 100) ?? "unknown"}`,
  };
}

module.exports = { classifyPromptRelevance };
