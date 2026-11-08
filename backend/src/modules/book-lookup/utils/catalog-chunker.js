const { chunkText } = require("./text-chunker");

// Stored Koha descriptions are a block format assembled by the MARC mapper:
//
//   <summary paragraphs>
//
//   Table of Contents:
//   <one entry per line>
//
//   Subjects: a, b, c
//   <notes>
//
// A single 1,000-char chunk over that blob dilutes a chapter list into noise.
// This splits the block back into its parts so a TOC becomes one chunk per
// entry (merged when entries are short) and boilerplate never becomes the
// whole evidence for a book.

const TOC_HEADER = /^table of contents:?$/i;
const SUBJECTS_HEADER = /^subjects:\s*/i;
// MARC notes that carry no retrievable content.
const BOILERPLATE_NOTE = /^(includes?\s+(index|bibliographical references?|bibliography|glossary)\b.*|(revision of|revised edition of)\b.*)$/i;

const TOC_ENTRY_SPLIT = /\s+--\s+/;
const TOC_GROUP_MIN_CHARS = 120;
const TOC_GROUP_MAX_CHARS = 700;

function isBoilerplateNote(line) {
  return BOILERPLATE_NOTE.test(line.trim());
}

// Split the stored description into { prose, tocEntries, subjects, notes }.
// With keepBoilerplate, informational notes survive instead of being dropped.
function parseCatalogDescription(description, { keepBoilerplate = false } = {}) {
  const text = typeof description === "string" ? description.replace(/\r\n/g, "\n").trim() : "";
  if (!text) return { prose: "", tocEntries: [], subjects: [], notes: [] };

  const blocks = text.split(/\n{2,}/);
  const prose = [];
  const tocEntries = [];
  const subjects = [];
  const notes = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    const first = lines[0];
    if (TOC_HEADER.test(first)) {
      // Entries follow the header line and run to the end of the block.
      for (const line of lines.slice(1)) {
        for (const entry of line.split(TOC_ENTRY_SPLIT)) {
          const cleaned = entry.replace(/\s+/g, " ").trim();
          if (cleaned) tocEntries.push(cleaned);
        }
      }
      continue;
    }

    if (SUBJECTS_HEADER.test(first)) {
      for (const line of lines) {
        const value = line.replace(SUBJECTS_HEADER, "").trim();
        if (value) subjects.push(value);
      }
      continue;
    }

    const kept = keepBoilerplate ? lines : lines.filter((line) => !isBoilerplateNote(line));
    if (kept.length > 0) prose.push(kept.join("\n"));
  }

  return { prose: prose.join("\n\n").trim(), tocEntries, subjects, notes };
}
// Merge short TOC entries so a 40-chapter list becomes a handful of chunks
// instead of 40 three-word ones, while never exceeding the embedding window.
function groupTocEntries(entries) {
  const groups = [];
  let current = "";
  for (const entry of entries) {
    if (!current) {
      current = entry;
      continue;
    }
    const next = `${current} -- ${entry}`;
    const staysShort = next.length <= TOC_GROUP_MAX_CHARS;
    // Keep filling while the group is still short enough to be a weak chunk.
    if (staysShort && current.length < TOC_GROUP_MIN_CHARS) {
      current = next;
      continue;
    }
    groups.push(current);
    current = entry;
  }
  if (current) groups.push(current);
  return groups;
}

/**
 * Chunks a stored Koha description into retrieval units.
 * Returns [{ text, kind }] where kind is "summary" | "toc" | "subjects".
 * Always returns at least one unit when the description has any content.
 */
function chunkCatalogDescription(description, { chunkSize } = {}) {
  const { prose, tocEntries, subjects } = parseCatalogDescription(description);
  const units = [];

  for (const chunk of chunkText(prose, chunkSize ? { chunkSize } : {})) {
    units.push({ text: chunk.content, kind: "summary" });
  }
  for (const group of groupTocEntries(tocEntries)) {
    units.push({ text: `Table of Contents: ${group}`, kind: "toc" });
  }
  if (subjects.length > 0) {
    units.push({ text: `Subjects: ${subjects.join(", ")}`, kind: "subjects" });
  }

  // A description made only of boilerplate still carries the book's identity
  // note ("Revision of: ... [2019], 8th ed."). Keeping it as one weak chunk
  // beats wiping the book's only stored evidence.
  if (units.length === 0) {
    const fallback = parseCatalogDescription(description, { keepBoilerplate: true }).prose;
    if (fallback) units.push({ text: fallback, kind: "summary" });
  }

  return units;
}

module.exports = {
  parseCatalogDescription,
  groupTocEntries,
  chunkCatalogDescription,
};
