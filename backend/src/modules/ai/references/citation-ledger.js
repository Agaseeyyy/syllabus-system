"use strict";

const { normalizeTitle } = require("./citation-matching");

// Every source this run has already been handed, across both engines.
//
// Search budgets deliberately stay per-phase — each bulk chunk needs its own
// catalog allowance or a long document loses topic coverage — but a citation may
// only be used once per run. Without a shared record, the bounded append and the
// bulk reference list can each add the same book and the instructor reviews two
// copies of one source.
//
// Titles are the practical key: a verified citation line and a generated one
// share the title text but not formatting, edition wording, or the catalog link
// position. Very short titles are skipped because they match too loosely to be
// evidence of a duplicate.
const MIN_TITLE_SIGNAL = 8;

function createCitationLedger() {
  const titles = new Set();
  const refIds = new Set();
  return {
    claim(entry) {
      if (!entry) return;
      // Lower-cased: a citation line is normalized before comparison, and
      // catalog ids arrive upper-cased (`F51a…` inside `#ref-F51a…`).
      if (entry.refId) refIds.add(String(entry.refId).toLowerCase());
      const title = normalizeTitle(entry.title ?? "");
      if (title.length >= MIN_TITLE_SIGNAL) titles.add(title);
    },
    // Citation lines already supplied elsewhere in this run.
    claimed(lines = []) {
      return lines.filter((line) => {
        const text = normalizeTitle(line);
        if ([...refIds].some(id => text.includes(id))) return true;
        for (const title of titles) if (text.includes(title)) return true;
        return false;
      });
    },
    // A repair attempt re-runs the same operations from scratch: claims from a
    // rejected attempt must not turn that attempt's own sources into duplicates
    // on the retry. Callers snapshot before an attempt and restore on rejection.
    snapshot() { return { titles: [...titles], refIds: [...refIds] }; },
    restore(mark) {
      titles.clear();
      refIds.clear();
      for (const title of mark?.titles ?? []) titles.add(title);
      for (const id of mark?.refIds ?? []) refIds.add(id);
    },
    get size() { return titles.size + refIds.size; },
  };
}

module.exports = { createCitationLedger };
