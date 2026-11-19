"use strict";

// §54 FIX #5 — make the "no reviewable changes" dead-end actionable.
//
// The fail-closed no-op is correct, but its terminal message was generic while
// the real grounding reasons lived only in job events (which the UI's failed
// branch does not render). Carry the verbatim reason-bearing events into the
// terminal error so the instructor sees WHY without a frontend change.
// No new clarification kind is invented; existing mapped kinds are untouched.

const GENERIC_NOOP = "The request produced no reviewable changes. Nothing was saved.";

// Only events that actually explain a refusal. Timing/progress/model/failed
// events are noise and are deliberately excluded. Order is verbatim event
// order; grounding gaps first (they are the most relevant), then other reasons.
const REASON_EVENT_TYPES = new Set(["grounding_gap", "guard_rejected", "citation_reuse"]);
const MAX_REASONS = 3;
const MAX_TOTAL_LENGTH = 600;

/**
 * @param {string} message terminal error message
 * @param {Array<{type?: string, message?: string}>} events job event ring buffer
 * @returns {string} message unchanged when it is not the generic no-op or no
 *   reason-bearing events exist; otherwise the generic line followed by the
 *   verbatim reason text.
 */
function withGroundingReasons(message, events) {
  const text = typeof message === "string" ? message : "Generation failed. Please try again.";
  if (text !== GENERIC_NOOP) return text;
  if (!Array.isArray(events) || events.length === 0) return text;

  const reasons = events
    .filter((event) => event && REASON_EVENT_TYPES.has(event.type) && typeof event.message === "string" && event.message.trim())
    .map((event) => event.message.trim())
    // The failed event repeats the generic line; never duplicate it.
    .filter((line) => line !== GENERIC_NOOP);
  if (reasons.length === 0) return text;

  const selected = [];
  let length = text.length;
  for (const reason of reasons) {
    const addition = reason.length + 1;
    if (length + addition > MAX_TOTAL_LENGTH && selected.length > 0) break;
    selected.push(reason);
    length += addition;
    if (selected.length >= MAX_REASONS) break;
  }
  if (selected.length === 0) return text;
  return `${text} ${selected.join(" ")}`;
}

module.exports = { withGroundingReasons, GENERIC_NOOP };
