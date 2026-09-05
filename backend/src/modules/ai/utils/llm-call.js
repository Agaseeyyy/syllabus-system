"use strict";

// One LLM call and its retry ladder: the single streamText invocation
// (SSE transport, tools, JSON extraction, validation) plus the chunk-level
// retry policy (validation feedback, provider-busy backoff, parallel-strike
// degrade, tool-budget forced finalization).
//
// WHY streamText and not generateText: multiple relays answer NON-streaming
// requests with an SSE-framed body (": PING" keep-alives + chunk envelope) —
// the SDK's single-shot JSON parser then fails with "Invalid JSON response"
// on exactly the long calls that trip keep-alives (measured live on
// unorouter: small calls parse fine, 4k-token chunks fail every time, while
// the same payload streamed works in 11s). Streaming is also the only mode
// where our TTFB watchdog measures real first-byte time instead of the
// relay's full buffered generation time.

const { streamText, stepCountIs } = require("ai");
const {
  ProviderBusyError,
  looksLikeProviderBusyText,
  isTransientProviderError,
  busyDelayMs,
  sleep,
} = require("./retry");
const { getVercelModel } = require("../../../shared/lib/llm-client");
const { AppError } = require("../../../shared/utils/AppError");
const { parseAndValidate } = require("./parse-validate");
const { MAX_BOOK_SEARCHES } = require("../references");

// Agent-loop ceiling for tool-carrying calls: the model gets 12 steps to
// finish searching and emit JSON.
const MAX_TOOL_STEPS = 12;

// Reasoning budget multiplier when AI_THINKING=on: reasoning-capable
// upstreams on the relay bill reasoning_content against maxOutputTokens,
// so the answer's allocation must grow to hold both. 4x keeps the answer
// floor at the original cap while leaving room for extended reasoning.
const THINKING_BUDGET_MULTIPLIER = 4;

/**
 * Run one LLM call and validate its output. Tool-carrying calls disable
 * provider "thinking" (measured: relays choke on thinking + tools) and get a
 * prepareStep guard that revokes the tools once MAX_BOOK_SEARCHES calls were
 * made, so the model MUST produce text.
 * @param {object} options
 * @param {object} options.llmModel - ai-sdk model (tool-less variant)
 * @param {string} options.systemPrompt
 * @param {string} options.syllabusPrompt
 * @param {object} options.zodSchema - zod schema for the output
 * @param {object} options.structure - template structure
 * @param {object} options.schemaOptions - schema build options
 * @param {object} options.tools - ai-sdk tools (empty = plain call)
 * @param {number} [options.maxTokens=16000]
 * @param {string[]} [options.toolCollector] - collects lookupBook outputs for citation verification
 * @param {Array<object>} [options.usageCollector] - collects token usage
 * @param {number} [options.temperature=0.2] - 0 for transcription tasks (references)
 * @returns {Promise<object>} validated suggestion object
 */
async function generateOnce({ llmModel: _llmModel, systemPrompt, syllabusPrompt, zodSchema, structure, schemaOptions, tools, maxTokens = 16000, toolCollector, usageCollector, temperature = 0.2, useThinking = false }) {
  const hasTools = Object.keys(tools ?? {}).length > 0;
  // Thinking control — three levels, most specific wins:
  //   per-call useThinking flag (selective: rule-carrying chunks only, set
  //   by generate-chunked via AI_THINKING_CHUNKS) > global AI_THINKING=on
  //   > default OFF.
  // WHY default OFF: the relay rotates upstreams and thinking ones emit
  // reasoning_content billed against maxOutputTokens — on tight budgets
  // that burned the entire allocation (a 50-token ask produced 0 answer
  // chars). WHEN thinking is on, the output budget scales 4x so reasoning
  // and answer both fit (measured: thinking-on without scaling truncates).
  const isThinkingEnabled = useThinking || process.env.AI_THINKING === "on";
  const effectiveMaxTokens = isThinkingEnabled
    ? Math.max(maxTokens, THINKING_BUDGET_MULTIPLIER * maxTokens)
    : maxTokens;
  const model = getVercelModel(
    isThinkingEnabled ? {} : { extraBody: { thinking: { type: "disabled" } } },
  );
  const result = streamText({
    model,
    system: systemPrompt,
    prompt: syllabusPrompt,
    ...(hasTools
      ? {
          tools,
          stopWhen: stepCountIs(MAX_TOOL_STEPS),
          // Hard enforcement behind the prompt guidance: once the model has
          // made MAX_BOOK_SEARCHES tool calls, revoke tools for all remaining
          // steps so it MUST produce text. The app-level counter in the tool
          // execute is the backstop; this is the lock.
          prepareStep: async ({ steps }) => {
            const calls = (steps ?? []).flatMap((step) => step.toolCalls ?? []).length;
            return calls >= MAX_BOOK_SEARCHES ? { toolChoice: "none" } : {};
          },
        }
      : {}),
    // Transcription-accuracy tasks (references chunk copies Citation lines)
    // run greedy; creative chunks keep the default.
    temperature,
    maxOutputTokens: effectiveMaxTokens,
    // WHY zero: the ai-sdk wraps every model call in its own retry ladder
    // (default maxRetries=2, 2s/4s backoff + relay retry-after headers).
    // When our stall watchdog fails a stream, the SDK silently re-fetches —
    // each re-fetch can stall again — and the whole sequence surfaced as ONE
    // 736s "attempt 0" (watchdog fired at 45s). Retry ownership lives in
    // generateChunkWithRetry, which understands validation feedback, busy
    // backoff, and parallel-strike; the SDK's hidden retries only multiply
    // the wall-clock cost of a dead upstream pick.
    maxRetries: 0,
  });
  // Await the aggregated stream result — everything below consumes the same
  // shape generateText used to return (text, steps, usage).
  const [resultText, resultSteps, usage] = await Promise.all([
    result.text,
    result.steps,
    result.usage,
  ]);
  // steps is PromiseLike<StepResult[]>; normalize defensively for the
  // fire-and-forget shapes some runtimes return.
  const steps = Array.isArray(resultSteps) ? resultSteps : [];

  // Fail fast on provider rate-limit/error bodies (tiny non-JSON payloads)
  // instead of letting JSON.parse produce a misleading "AI returned invalid
  // JSON". Also covers the json_object+tools edge case where the model spends
  // its budget on tool calls and ends without emitting final content.
  if (looksLikeProviderBusyText(resultText)) {
    const endedOnTools =
      !resultText.trim() &&
      steps.some((step) => (step.toolResults ?? []).length > 0 || (step.toolCalls ?? []).length > 0);
    if (endedOnTools) {
      // Deterministic agent-loop exhaustion, NOT provider busyness: retrying
      // the identical loop usually burns the same steps again. Fail fast with
      // the short non-busy retry budget instead of 4 long busy backoffs.
      const err = new AppError("Model used all tool steps without producing JSON content", 502);
      err.status = "AI_TOOL_BUDGET_EXHAUSTED";
      throw err;
    }
    throw new ProviderBusyError(
      `Provider returned busy/non-JSON payload (len=${resultText.trim().length})`,
    );
  }

  // Collect lookupBook outputs across all steps so reference rows can later
  // be verified against what the model actually saw.
  if (typeof toolCollector?.push === "function") {
    for (const step of steps) {
      for (const toolResult of step.toolResults ?? []) {
        const output = toolResult.output ?? toolResult.result ?? toolResult;
        toolCollector.push(typeof output === "string" ? output : JSON.stringify(output));
      }
    }
  }
  if (Array.isArray(usageCollector) && usage) usageCollector.push(usage);
  const validated = parseAndValidate(resultText, zodSchema, structure, schemaOptions);
  return validated;
}

/**
 * Generate one chunk with the retry ladder. Validation rejections feed the
 * Zod message back to the model verbatim (it names the exact required row
 * count); provider-busy errors back off longer; a TTFB timeout while a
 * sibling request is in flight flips parallelStrike (the scheduler degrades
 * to sequential — retrying the same 2-wide pattern can never succeed while
 * the relay's concurrency limit binds); tool-budget exhaustion finalizes
 * once without tools, feeding back the books already collected.
 * @param {object} options - generateOnce options plus attempt policy
 * @param {{hit: boolean}|null} [options.parallelStrike] - shared degrade signal
 * @returns {Promise<object>} validated chunk result
 */
async function generateChunkWithRetry(options) {
  const { parallelStrike = null, temperature = 0.2 } = options;
  const MAX_RETRIES = 2; // non-busy errors keep the original short retry budget
  const BUSY_MAX_RETRIES = 4;
  const TTFB_TIMEOUT_ERR = /LLM TTFB timeout/i;
  let lastErr;
  let validationFeedback = "";
  let attemptTools = options.tools;
  let triedForcedFinal = false;
  for (let attemptIndex = 0; attemptIndex <= BUSY_MAX_RETRIES; attemptIndex++) {
    const attemptStartedAt = Date.now();
    try {
      const output = await generateOnce({
        ...options,
        syllabusPrompt: options.syllabusPrompt + validationFeedback,
        tools: attemptTools,
        temperature,
      });
      if (attemptIndex > 0) {
        console.warn(`[ai/llm-call] chunk attempt ${attemptIndex} succeeded in ${((Date.now() - attemptStartedAt) / 1000).toFixed(1)}s`);
      }
      return output;
    } catch (err) {
      lastErr = err;
      // Validation rejections must reach the model: the Zod message names the
      // exact required row count ("Array must contain exactly N element(s)") —
      // feed it back verbatim so retries can match pinned row counts.
      if (/AI output failed validation|AI returned invalid JSON/.test(String(err?.message))) {
        validationFeedback = `\n\nPREVIOUS OUTPUT REJECTED — ${err.message}. Regenerate every rejected array with EXACTLY the row count stated in the OUTPUT JSON SHAPE.`;
      }
      // Provider concurrency ceiling: a TTFB timeout while a sibling request
      // is in flight means the relay queues concurrent calls instead of
      // serving them (measured: single-stream chunks always succeed,
      // parallel pairs hang headerless 100% of the time on two different
      // free relays). Retrying the same 2-wide pattern can never succeed
      // while the limit binds, so tell the scheduler to degrade to
      // sequential immediately and rethrow without burning the busy ladder.
      if (parallelStrike && TTFB_TIMEOUT_ERR.test(String(err?.message))) {
        parallelStrike.hit = true;
        throw err;
      }
      // Tool-budget exhaustion: don't burn another full agent loop —
      // finalize WITHOUT tools, feeding back the books already collected.
      // One shot.
      if (err?.status === "AI_TOOL_BUDGET_EXHAUSTED" && !triedForcedFinal) {
        triedForcedFinal = true;
        attemptTools = {};
        const collected = (Array.isArray(options.toolCollector) ? options.toolCollector : []).join("\n").slice(0, 6000);
        validationFeedback = `\n\nTOOL BUDGET EXHAUSTED — no more searches. Produce the final JSON NOW using these collected book results (cite only these, verbatim):\n${collected}`;
        console.warn(`[ai/llm-call] tool budget exhausted; forced no-tool finalization`);
        continue;
      }
      const isBusy = isTransientProviderError(err);
      const maxRetries = isBusy ? BUSY_MAX_RETRIES : MAX_RETRIES;
      console.warn(`[ai/llm-call] chunk attempt ${attemptIndex} failed in ${((Date.now() - attemptStartedAt) / 1000).toFixed(1)}s (busy=${isBusy}): ${String(err?.message).slice(0, 160)}`);
      if (attemptIndex === maxRetries) throw err;
      await sleep(isBusy ? busyDelayMs(attemptIndex) : 500 * (attemptIndex + 1));
    }
  }
  throw lastErr;
}

module.exports = {
  generateOnce,
  generateChunkWithRetry,
};
