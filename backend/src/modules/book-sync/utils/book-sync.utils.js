function deduplicateBooks(rawBooks) {
  if (!Array.isArray(rawBooks)) return [];

  const seen = new Map();
  for (const book of rawBooks) {
    // A Koha biblio is the catalog record; two biblios that share an ISBN or a
    // title are still two books (another copy, another printing, another issue
    // of a serial). Keying CSPC rows by isbn/title silently dropped those —
    // 175 of 10,000 live items collapsed into a neighbour before their first
    // upsert. Non-CSPC sources have no biblio id and keep the old keys.
    // The biblio id decides on its own: a CSPC row always carries one, and
    // trailing merge tags (e.g. OPEN_ALEX) must not push it back to isbn keys.
    const biblioId = book?.rawData?.biblioId;
    const key = biblioId != null && biblioId !== ""
      ? `cspc:${biblioId}`
      : book?.isbn13 || book?.isbn10 || book?.openLibraryKey || book?.title;
    if (!key) continue;

    const existing = seen.get(key);
    if (existing) {
      existing.sourceTags = mergeSourceTags(
        existing.sourceTags || [],
        book.sourceTags || [],
      );
    } else {
      seen.set(key, { ...book, sourceTags: book.sourceTags || [] });
    }
  }
  return Array.from(seen.values());
}

function buildSearchQueriesFromCourses(courses, maxQueries = 50) {
  if (!Array.isArray(courses)) return [];

  const seen = new Set();
  const out = [];

  for (const course of courses) {
    const title = (course?.title ?? "").trim();
    const courseCode = (course?.courseCode ?? "").trim();

    const candidates = [];
    if (title) candidates.push(title);

    const codeStripped = courseCode.split(/\d/)[0]?.trim();
    if (codeStripped && codeStripped !== courseCode) candidates.push(codeStripped);

    const firstWord = title.split(/\s+/)[0];
    if (firstWord && firstWord !== title && firstWord.length > 2) {
      candidates.push(firstWord);
    }

    for (const q of candidates) {
      const key = q.toLowerCase();
      if (!seen.has(key) && q.length > 0) {
        seen.add(key);
        out.push(q);
        if (out.length >= maxQueries) return out;
      }
    }
  }
  return out;
}

function mergeSourceTags(existing, incoming) {
  const set = new Set();
  for (const t of existing ?? []) if (t) set.add(t);
  for (const t of incoming ?? []) if (t) set.add(t);
  return Array.from(set);
}

function normalizeAuthorName(name) {
  return (name ?? "")
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function cleanTitlePart(value) {
  if (typeof value !== "string") return null;
  return stripTitlePunctuation(value);
}

// Trailing ISBD punctuation left behind by imports: "Title :", "Title /",
// "Title ," and statement-of-responsibility colons. A trailing period is kept
// for normal sentence titles ("CNC basics.") and only removed when it is part
// of " ." or repeated ("Title..").
function stripTitlePunctuation(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  const cleaned = trimmed
    .replace(/[\s:/;,]+$/, "")
    .replace(/(?<=\S)\.{2,}$/, "")
    .replace(/\s+\.$/, "")
    .trim();
  return cleaned || null;
}

function titleNeedsCleanup(value) {
  if (typeof value !== "string") return false;
  const cleaned = stripTitlePunctuation(value);
  return cleaned != null && cleaned !== value.replace(/\s+/g, " ").trim();
}

function cleanAuthorName(value) {
  if (typeof value !== "string") return null;
  const cleaned = value
    .replace(/\[.*?\]/g, "")
    .replace(/\(.*?\)/g, "")
    .replace(/\s+/g, " ")
    .replace(/[.,;:/]+$/g, "")
    .trim();
  return cleaned || null;
}

function normalizeDescription(value) {
  if (typeof value !== "string") return null;
  const cleaned = value.trim();
  return cleaned || null;
}

function isBlankText(value) {
  return typeof value !== "string" || value.trim().length === 0;
}

function mergeRawData(existing, incoming) {
  const base = existing && typeof existing === "object" && !Array.isArray(existing) ? existing : null;
  const next = incoming && typeof incoming === "object" && !Array.isArray(incoming) ? incoming : null;
  if (!base) return next ? { ...next } : null;
  if (!next) return { ...base };

  const merged = { ...base };
  for (const [key, value] of Object.entries(next)) {
    if (value == null) continue;
    if (Array.isArray(value) && value.length === 0 && Array.isArray(merged[key]) && merged[key].length > 0) {
      continue;
    }
    merged[key] = value;
  }
  return merged;
}

function mergeAuthors(...lists) {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const author of list || []) {
      if (!author?.name) continue;
      const name = author.name.replace(/\s+/g, " ").trim();
      const normalized = normalizeAuthorName(name);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      out.push({ ...author, name });
    }
  }
  return out;
}

module.exports = {
  deduplicateBooks,
  buildSearchQueriesFromCourses,
  mergeSourceTags,
  normalizeAuthorName,
  cleanTitlePart,
  cleanAuthorName,
  stripTitlePunctuation,
  titleNeedsCleanup,
  normalizeDescription,
  isBlankText,
  mergeRawData,
  mergeAuthors,
};
