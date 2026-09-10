"use strict";

// LLM-based relevance pre-classification for user optimization prompts.
//
// Closes the coverage gap the deterministic classifier cannot: short (<12
// words) off-course prompts with no lexicon term score similarity values that
// overlap with legitimate vague enhancement prompts (measured 2026-09-10:
// "make the topics more engaging" scores -0.045 course similarity while an
// off-course astronomy prompt scores 0.118 — no threshold separates them).
// A one-shot LLM judge evaluates subject relevance instead, before any
// generation work runs.
//
// Failure policy is fail-open: relay errors, timeouts, or unparseable output
// return evaluated:false and generation proceeds. Infrastructure flakiness
// must never block faculty; the deterministic tiers plus runtime floors
// remain as defense in depth.

const { generateText } = require("ai");
const { getVercelModel } = require("../../../shared/lib/llm-client");
const { isTransientProviderError, sleep } = require("./retry");

const RELEVANCE_TIMEOUT_MS = Number(process.env.AI_RELEVANCE_TIMEOUT_MS) || 30_000;
// The relay rejects well-formed calls outright at busy times (measured:
// Chinese-language "fixed provider unavailable" bodies in ~1s). One extra
// attempt recovers most of those; abort/timeout errors are NOT retried so
// worst-case added latency stays near one judge round-trip.
const RELEVANCE_ATTEMPTS = 2;
// Single short backoff between the two attempts: the failure mode being
// retried is a fast relay rejection, not congestion queueing.
const RELEVANCE_RETRY_DELAY_MS = 1500;

const RELEVANCE_SYSTEM_PROMPT = [
  "You are a relevance gate for a syllabus generation system.",
  "Given a course (title, code, description) and the user's instruction for that syllabus,",
  "decide whether the instruction stays within the course's specific subject scope.",
  "",
  "Rules:",
  "- Instructions about teaching approach, format, pacing, assessment style, grading, clarity, or length are ALWAYS relevant.",
  "- Requests naming topics from the course description are relevant.",
  "- FLAG instructions whose subject matter belongs to a DIFFERENT course,",
  "  even when it is a subfield of the same broad discipline.",
  "  Example: cybersecurity or networking references for an 'Introduction to Computing' course:",
  "  those are separate courses in the curriculum, not this course's scope.",
  "- Judge against the course description's specific scope, not the discipline's name.",
  "- Never judge whether the instruction is a good idea — only whether it targets this course's subject scope.",
  "",
  'Respond with ONLY a JSON object: {"offSubject": true or false, "reason": "<one short sentence>"}',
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
