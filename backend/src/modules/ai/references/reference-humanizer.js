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

// "Patt, Yale N. 2020. Introduction to computing systems." → the author
// span is everything before the PUBLISH year. MARC strings also carry
// birth-year fragments glued to names ("Whitman, Michael E 1964-, …"),
// so when the span after the first year still looks like author soup
// (4+ comma pieces), the LAST year in the line is the publish year and
// the author span is everything before it.
function splitAtYear(line) {
  const yearMatches = [...line.matchAll(/\b(1[89]\d{2}|20\d{2})/g)];
  if (yearMatches.length === 0) return null;
  const lastIndex = yearMatches[yearMatches.length - 1].index;
  const firstIndex = yearMatches[0].index;
  // Pick the last year when commas keep appearing after the first one —
  // author-soup continues past birth-year fragments. Otherwise the first.
  const between = line.slice(firstIndex + 4, lastIndex);
  const useIndex = between.includes(",") ? lastIndex : firstIndex;
  if (useIndex < 10) return null;
  return { authors: line.slice(0, useIndex).trim(), rest: line.slice(useIndex).trim() };
}

// A MARC-mangled author list is comma-soup ("Roth, Charles H, John, Lizy
// Kurian, Sharma, Sanjay"). Human style: capitalize first letters and take
// the leading surname+initials of each person the catalog string exposes,
// then truncate to the FIRST author + et al. — the approved syllabi never
// list more than three names.
function shortenAuthorSpan(authors) {
  const cleaned = authors
    .replace(/\s+/g, " ")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (cleaned.length === 0) return authors;
  const first = cleaned[0].replace(/\s+(\w)\b/g, (_, initial) => " " + initial.toUpperCase() + ".");
  // second author heuristic: the next 1-2 comma pieces often hold another
  // person's "Lastname, Given"; without reliable MARC parsing we stop at
  // the first author + et al. when the span clearly packs many people.
  const packed = cleaned.length >= 4;
  if (packed) return `${first} et al.`;
  const second = cleaned[1] ? cleaned[1].trim() : null;
  if (second && !/^(jr|sr|ph\.?d|md)$/i.test(second)) {
    return `${first}, ${second.replace(/\s+(\w)\b/g, (m) => m.toUpperCase())}`;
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
      const shortAuthors = shortenAuthorSpan(parts.authors);
      return `${shortAuthors} ${parts.rest}`;
    })
    .join("\n");
}

module.exports = {
  humanizeReferenceEntries,
};
