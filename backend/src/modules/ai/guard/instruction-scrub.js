"use strict";

// Instruction-bleed scrub shared by the section and chunked paths.
// WHY: the model smuggles user-instruction vocabulary into topic fields as
// sub-bullets that reuse in-course words, so the deterministic instruction
// guard cannot reject the instruction outright. This strips instruction-only
// words line by line (QA: 0.21+ anchors survived as metaphor sub-bullets).
// Skips outcome/grading loop keys: grading vocabulary legitimately echoes
// instruction words.

const { isFreeOfInstructionBleed } = require("../references");

const TOPIC_FIELD = /^(topics?|content_area|content_areas?|desired_learning_outcomes|week|title)$/i;

/**
 * Remove instruction-bleed lines from topic fields of loop rows, in place.
 * @param {object} result - generation result keyed by loop/variable name
 * @param {string} instruction - the user instruction (may be empty)
 * @param {string} courseTextLower - course title+code+description, lowercased
 * @param {string} logLabel - caller tag for log lines ("ai.service" etc.)
 * @param {string[]} authorizedConcepts - instructor-named cross-cutting themes
 *   that are authoritative content (extracted once by request facts)
 */
function scrubInstructionBleed(result, instruction, courseTextLower, logLabel, authorizedConcepts = []) {
  const instructionText = String(instruction ?? "");
  if (!instructionText.trim()) return;
  for (const [key, rows] of Object.entries(result)) {
    if (!Array.isArray(rows) || /outcome|grading|assessment|requirement|measure/i.test(key)) continue;
    let bled = 0;
    const scrubbed = rows
      .map((row) => {
        if (!row || typeof row !== "object") return row;
        const next = { ...row };
        for (const [field, value] of Object.entries(row)) {
          if (typeof value !== "string" || !TOPIC_FIELD.test(field)) continue;
          const lines = value.split(/\n+/);
          const kept = lines.filter((line) => isFreeOfInstructionBleed(line, instructionText, courseTextLower, authorizedConcepts));
          if (kept.length !== lines.length) {
            bled += lines.length - kept.length;
            next[field] = kept.join("\n");
          }
        }
        return next;
      })
      // Remove rows where all scrubbed topic fields are empty.
      .filter((row) =>
        row && typeof row === "object"
          ? Object.values(row).some((v) => (typeof v === "string" ? v.trim() !== "" : v != null))
          : true,
      );
    if (bled > 0) {
      console.warn(`[${logLabel}] instruction-bleed scrub: removed ${bled} sub-bullet(s) with instruction-only vocabulary from ${key}`);
      result[key] = scrubbed;
    }
  }
}

module.exports = {
  scrubInstructionBleed,
};
