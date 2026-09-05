"use strict";

// Humanize citation lines after grounding: the catalog's Citation lines
// carry comma-mangled MARC author lists ("Pratt, Philip J, Adamski, Joseph
// J, Starks, Joy L, Last, Mary Z, Taylor…") that no faculty member would
// write. The approved campus syllabi use "Firstauthor, I., Secondauthor,
// I., et al." — ~15 words per entry (measured: catalog lines 27+).
//
// Runs AFTER verification/repair, so it only touches author spans — the
// title, publisher, year, and URL are what the grounding layers match, so
// they pass through untouched. Zero LLM calls.

// "Patt, Yale N. 2020. Introduction to computing systems." → the citation
// format is "Authors. YEAR. Title. Publisher. URL", so the author span ends
// at the first ". " that precedes a publish year or "(unknown year)". MARC
// birth-year fragments glued INSIDE the soup ("Whitman, Michael E, 1964-,
// Mattford, Herbert J, …") must not terminate the span — they are author
// data, not the publish year (measured: splitting at the first year left
// half the soup in the output, and "et al. 1971-" swallowed the span start).
const AUTHOR_SPAN_END = /\.\s+(?=\((?:unknown year|n\.d\.)\)|\b(?:1[89]\d{2}|20\d{2})\b(?!-))/;
function splitAtYear(line) {
  const match = line.match(AUTHOR_SPAN_END);
  if (!match || match.index < 4) return null;
  return {
    authors: line.slice(0, match.index).trim(),
    rest: line.slice(match.index + 1).trim(),
  };
}

// A MARC-mangled author list is comma-soup ("Roth, Charles H, John, Lizy
// Kurian, Sharma, Sanjay"), sometimes with birth-year fragments ("Kaushik,
// A 1971-, Kumar, Manoj") and repeated pieces from bad authority links.
// Human style: strip year fragments and repeat pieces, then truncate to the
// FIRST author + et al. when the span packs more than one person — the
// approved syllabi never list more than three names, and dirty catalog
// data cannot be paired reliably.
function shortenAuthorSpan(authors) {
  const pieces = authors
    .replace(/\s+/g, " ")
    .split(",")
    .map((part) => part.trim())
    .map((part) => part.replace(/\s*\b(?:1[89]\d{2}|20\d{2})\s*-\s*$/, "").trim())
    .filter((part) => part && !/^\b(?:1[89]\d{2}|20\d{2})\s*-$/.test(part))
    .filter((piece, index, all) => index === 0 || piece !== all[index - 1]);
  if (pieces.length === 0) return authors;
  const first = pieces[0].replace(/\s+(\w)\b/g, (_, initial) => " " + initial.toUpperCase() + ".");
  if (pieces.length >= 3) {
    return /et al\.?$/i.test(first) ? first : `${first} et al.`;
  }
  const second = pieces[1];
  if (second && !/^(jr|sr|ph\.?d|md)$/i.test(second)) {
    return `${first}, ${second}`;
  }
  return first;
}

/**
 * Shorten each citation line's author span to human style in place.
 * Only author spans change; titles, years, publishers, and URLs are
 * preserved (they are what grounding matched).
 * @param {string} referenceText - the reference list (one entry per line)
 * @returns {string} the humanized list
 */
function humanizeReferenceEntries(referenceText) {
  const lines = String(referenceText ?? "").split("\n");
  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (trimmed.length <= 25) return line; // headings, blanks, short lines
      if (/^(books|professional|scholarly|research|writing)/i.test(trimmed)) return line; // category headings
      const parts = splitAtYear(trimmed);
      if (!parts) return line; // no year — leave untouched
      const shortAuthors = shortenAuthorSpan(parts.authors).replace(/\.$/, "");
      // Cosmetic MARC remnants: doubled periods ("Mark L.. Gillenson"),
      // subtitle colons ("kali Linux book :.") and orphan slashes
      // ("mathematics /.") — cleaned on the assembled line so kept model
      // lines get the same treatment. "//" lookarounds protect URLs.
      return `${shortAuthors}. ${parts.rest}`
        .replace(/(?<!\/)\.{2,}(?!\/)/g, ".")
        .replace(/\s+:\s*\./g, ".")
        .replace(/\s+\/\s*\./g, ".");
    })
    .join("\n");
}

module.exports = {
  humanizeReferenceEntries,
};
