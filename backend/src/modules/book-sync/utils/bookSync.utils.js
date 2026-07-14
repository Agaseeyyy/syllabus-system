function deduplicateBooks(rawBooks) {
  if (!Array.isArray(rawBooks)) return [];

  const seen = new Map();
  for (const book of rawBooks) {
    const key = book?.isbn13 || book?.isbn10 || book?.openLibraryKey || book?.title;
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

module.exports = {
  deduplicateBooks,
  buildSearchQueriesFromCourses,
  mergeSourceTags,
  normalizeAuthorName,
};
