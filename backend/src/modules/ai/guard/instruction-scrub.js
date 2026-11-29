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

// Rich-text cells arrive as HTML. Splitting only on newlines treats a whole
// <ul>…</ul> as one line, so a single instruction-only bullet blanks the cell.
// Remove complete block units instead and keep the surrounding markup.
const BLOCK_UNIT_RE = /<(p|li|h[1-6]|div)\b[^>]*>[\s\S]*?<\/\1>/gi;
const EMPTY_BLOCK_RE = /<(ul|ol|p|h[1-6]|div)\b[^>]*>\s*<\/\1>/gi;

function plainText(value) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

// Split at block boundaries and <br>/newline separators, then keep only the
// units the bleed check accepts. Inline markup inside a unit is preserved.
function scrubRichText(value, isAllowed) {
  const source = String(value ?? "");
  let out = "";
  let dropped = 0;
  let lastIndex = 0;
  const keepText = (text) => {
    const parts = String(text).split(/(\n+|<br\s*\/?>)/i);
    for (const part of parts) {
      if (!part) continue;
      if (/^(?:\n+|<br\s*\/?>)$/i.test(part) || !plainText(part)) { out += part; continue; }
      if (isAllowed(plainText(part))) out += part;
      else dropped += 1;
    }
  };
  for (const match of source.matchAll(BLOCK_UNIT_RE)) {
    keepText(source.slice(lastIndex, match.index));
    if (isAllowed(plainText(match[0]))) out += match[0];
    else dropped += 1;
    lastIndex = match.index + match[0].length;
  }
  keepText(source.slice(lastIndex));
  if (!dropped) return { value, dropped: 0 };
  let cleaned = out;
  for (let index = 0; index < 3; index++) {
    const next = cleaned.replace(EMPTY_BLOCK_RE, "");
    if (next === cleaned) break;
    cleaned = next;
  }
  return { value: cleaned.trim(), dropped };
}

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
          const scrubbed = scrubRichText(value, (unit) =>
            isFreeOfInstructionBleed(unit, instructionText, courseTextLower, authorizedConcepts));
          if (scrubbed.dropped > 0) {
            bled += scrubbed.dropped;
            next[field] = scrubbed.value;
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
      console.warn(`[${logLabel}] instruction-bleed scrub: removed ${bled} instruction-only unit(s) from ${key}`);
      result[key] = scrubbed;
    }
  }
}

module.exports = {
  scrubInstructionBleed,
};
