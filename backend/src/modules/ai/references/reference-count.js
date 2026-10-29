"use strict";

const { KOHA_MIN_CITES, REFERENCE_TOTAL_ENTRIES } = require("./constants");

const WORD_NUMBERS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
};

// A count is only trusted when it sits next to the word "reference(s)" and a
// reference verb appears before it. This avoids reading course years, weeks,
// or grading weights as bibliography sizes.
function parseRequestedReferenceCount(instruction) {
  const text = String(instruction ?? "");
  const match = text.match(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b[^.;]{0,40}?\b(?:references?|sources?|citations?|books?)\b/i);
  if (!match) return null;
  const raw = match[1].toLowerCase();
  const count = WORD_NUMBERS[raw] ?? Number(raw);
  if (!Number.isInteger(count) || count < 1) return null;
  const verb = [...text.slice(0, match.index).matchAll(/\b(add|append|include|insert|replace|refresh|update)\b/gi)].pop();
  return { count, verb: verb?.[1]?.toLowerCase() ?? null };
}

function referenceCountPolicy({ instruction, referenceActions = [] }) {
  const parsed = parseRequestedReferenceCount(instruction);
  if (!parsed) return null;
  const actions = new Set(referenceActions);
  const replacing = actions.has("replace") || actions.has("refresh") || ["replace", "refresh"].includes(parsed.verb);
  const adding = actions.has("add") || ["add", "append", "include", "insert"].includes(parsed.verb);
  if (replacing && adding) return null;
  if (replacing && parsed.count < KOHA_MIN_CITES) {
    return {
      action: "replace",
      count: parsed.count,
      conflict: `Library policy requires at least ${KOHA_MIN_CITES} verified CSPC references. A reference replacement with ${parsed.count} would not satisfy it. Add ${parsed.count} references to the existing list, or replace with at least ${KOHA_MIN_CITES}.`,
    };
  }
  if (parsed.count > REFERENCE_TOTAL_ENTRIES) {
    return {
      action: replacing ? "replace" : adding ? "add" : null,
      count: parsed.count,
      conflict: `The reference list is capped at ${REFERENCE_TOTAL_ENTRIES} entries. Request at most ${REFERENCE_TOTAL_ENTRIES}.`,
    };
  }
  return { action: replacing ? "replace" : adding ? "add" : null, count: parsed.count };
}

module.exports = { parseRequestedReferenceCount, referenceCountPolicy };
