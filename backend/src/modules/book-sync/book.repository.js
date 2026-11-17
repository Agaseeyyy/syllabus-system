const { prisma } = require("../../shared/lib/db");
const { MAX_BOOK_AGE_YEARS } = require("./utils/constants");
const {
  mergeRawData,
  mergeSourceTags,
  normalizeAuthorName,
  normalizeDescription,
} = require("./utils/book-sync.utils");

// Legacy malformed OAPEN bitstream URLs (pre-fix mapper embedded the full
// handle URI). Pruned on every upsert so they stop accumulating.
const BROKEN_OAPEN_URL_RE = /\/bitstream\/https?:\/\//;
const KOHA_OPAC_BIBLIO_RE = /biblionumber=(\d+)/;

// Keep only the OPAC url that points at this row's own biblio. A fused row can
// carry urls for several different biblios; unioning those onto the next fetch
// is what let one title-match absorb eight separate books. Non-OPAC urls
// (DOIs, OpenAlex/OAPEN landing pages) are left alone.
function pruneForeignKohaUrls(urls, biblioId) {
  const own = biblioId == null || biblioId === "" ? null : String(biblioId);
  return urls.filter((url) => {
    if (typeof url !== "string" || url.length === 0) return false;
    if (BROKEN_OAPEN_URL_RE.test(url)) return false;
    if (own == null) return true;
    const match = url.match(KOHA_OPAC_BIBLIO_RE);
    return !match || match[1] === own;
  });
}

// CSPC (Koha) records are identified by their biblio id. Matching them by ISBN
// or title is what conflated separate books into one row (and what let a
// duplicate import overwrite a neighbour's metadata). Non-CSPC sources keep
// the ISBN/OpenAlex/title matching they have always used.
const CSPC_TAG = "CSPC_LIBRARY";
// rawData must be selected: upsertBook merges it onto the stored row, and a
// lookup that hides it makes every write replace the whole object, dropping
// tableOfContents, subjects and the stored year source.
const CSPC_BIBLIO_SELECT = {
  id: true,
  description: true,
  publishYear: true,
  isbn13: true,
  isbn10: true,
  publisher: true,
  rawData: true,
};

// rawData.biblioId is stored as text everywhere, but rows written before that
// was enforced may hold a JSON number. Match the text form first, then the
// numeric one, so existing data keeps working until it is normalised.
async function findCspcBookByBiblioId(biblioId) {
  if (biblioId == null || biblioId === "") return null;
  const asText = String(biblioId);
  const asNumber = /^\d+$/.test(asText) ? Number(asText) : null;

  const base = {
    sourceTags: { array_contains: CSPC_TAG },
    rawData: { path: ["biblioId"], equals: asText },
  };
  const byText = await prisma.book.findFirst({ where: base, select: CSPC_BIBLIO_SELECT });
  if (byText) return byText;
  if (asNumber == null) return null;

  return prisma.book.findFirst({
    where: {
      sourceTags: { array_contains: CSPC_TAG },
      rawData: { path: ["biblioId"], equals: asNumber },
    },
    select: CSPC_BIBLIO_SELECT,
  });
}

async function upsertBook(rawBook) {
  if (!rawBook?.title) return { book: null, created: false };

  const isbn13 = rawBook.isbn13 || null;
  const isbn10 = rawBook.isbn10 || null;
  const openLibraryKey = rawBook.openLibraryKey || null;
  const isCspc = Array.isArray(rawBook.sourceTags) && rawBook.sourceTags.includes(CSPC_TAG);
  const biblioId = rawBook.rawData?.biblioId;

  // A CSPC biblio id IS the record's identity. Falling back to title/ISBN when
  // no row carries that id yet is what fused separate books that share a title:
  // the second "Nurse digest" updated the first row instead of creating its
  // own. When the id has no row, create one — never match by title.
  const existing = isCspc && biblioId != null && biblioId !== ""
    ? await findCspcBookByBiblioId(biblioId)
    : await prisma.book.findFirst({
        where: {
          ...(isCspc ? { sourceTags: { array_contains: CSPC_TAG } } : {}),
          OR: [
            isbn13 ? { isbn13 } : undefined,
            isbn10 ? { isbn10 } : undefined,
            !isCspc && openLibraryKey ? { openLibraryKey } : undefined,
            { title: rawBook.title },
          ].filter(Boolean),
        },
      });

  const incomingTags = rawBook.sourceTags || [];
  const mergedTags = existing
    ? mergeSourceTags(existing.sourceTags || [], incomingTags)
    : incomingTags;

  const incomingUrls = (rawBook.sourceUrls || []).filter(
    (u) => typeof u === "string" && u.length > 0 && !BROKEN_OAPEN_URL_RE.test(u),
  );
  const mergedUrls = existing
    ? [...new Set([...(existing.sourceUrls || []), ...incomingUrls])]
    : incomingUrls;
  const sourceUrls = isCspc
    ? pruneForeignKohaUrls(mergedUrls, biblioId)
    : mergedUrls.filter((u) => typeof u === "string" && u.length > 0 && !BROKEN_OAPEN_URL_RE.test(u));
  const keepExistingYear =
    existing?.publishYear != null &&
    (rawBook.publishYear == null ||
      (rawBook.publishYearSource != null && rawBook.publishYearSource !== "publication"));
  const rawData = mergeRawData(existing?.rawData, rawBook.rawData);
  if (rawData && Object.hasOwn(rawBook, "publishYearSource")) {
    if (keepExistingYear) {
      const existingYearSource = existing?.rawData?.kohaPublishYearSource;
      if (existingYearSource) rawData.kohaPublishYearSource = existingYearSource;
      else delete rawData.kohaPublishYearSource;
    } else if (rawBook.publishYearSource) {
      rawData.kohaPublishYearSource = rawBook.publishYearSource;
    }
  }

  const data = {
    title: rawBook.title,
    subtitle: rawBook.subtitle || null,
    description: normalizeDescription(rawBook.description) ?? normalizeDescription(existing?.description) ?? null,
    isbn10,
    isbn13,
    publishYear: keepExistingYear ? existing.publishYear : rawBook.publishYear ?? existing?.publishYear ?? null,
    publisher: rawBook.publisher || null,
    language: rawBook.language || null,
    coverUrl: rawBook.coverUrl || null,
    openLibraryKey,
    sourceTags: mergedTags,
    sourceUrls,
    rawData,
    lastSyncedAt: new Date(),
  };

  // A CSPC row's biblio id is its identity; once matched by it, don't let a
  // stale scalar overwrite the authoritative ISBN/publisher of the same book.
  if (isCspc && existing?.id) {
    if (!data.isbn13 && existing.isbn13) data.isbn13 = existing.isbn13;
  }

  const book = existing
    ? await prisma.book.update({ where: { id: existing.id }, data })
    : await prisma.book.create({ data });

  const authorConnects = [];
  for (const a of rawBook.authors || []) {
    if (!a?.name) continue;
    const norm = normalizeAuthorName(a.name);
    const author = await prisma.author.upsert({
      where: { normalizedName: norm },
      update: {
        openLibraryKey: a.openLibraryKey || undefined,
        name: a.name,
      },
      create: {
        name: a.name,
        normalizedName: norm,
        openLibraryKey: a.openLibraryKey || null,
      },
    });
    authorConnects.push({ id: author.id });
  }

  if (authorConnects.length > 0) {
    await prisma.book.update({
      where: { id: book.id },
      data: { authors: { set: authorConnects } },
    });
  }

  return { book, created: !existing };
}

/**
 * Create-only counterpart to upsertBook, for migrations that must never mutate
 * an existing row (the conflated-row split). Returns { created, reason } and
 * never updates: if a row already exists for this biblio (or isbn/title when no
 * biblio is given) the caller has to decide what to do.
 */
async function createBookIfAbsent(rawBook, { authors = [] } = {}) {
  if (!rawBook?.title) return { book: null, created: false, reason: "no-title" };

  const biblioId = rawBook.rawData?.biblioId;
  if (biblioId != null) {
    const existing = await findCspcBookByBiblioId(biblioId);
    if (existing) return { book: existing, created: false, reason: "biblio-exists" };
  }

  const book = await prisma.book.create({
    data: {
      title: rawBook.title,
      subtitle: rawBook.subtitle || null,
      description: normalizeDescription(rawBook.description),
      isbn10: rawBook.isbn10 || null,
      isbn13: rawBook.isbn13 || null,
      publishYear: rawBook.publishYear ?? null,
      publisher: rawBook.publisher || null,
      sourceTags: rawBook.sourceTags || [],
      sourceUrls: rawBook.sourceUrls || [],
      rawData: mergeRawData(null, rawBook.rawData),
      lastSyncedAt: new Date(),
    },
  });

  const connects = [];
  for (const entry of authors) {
    if (!entry?.name) continue;
    const normalizedName = normalizeAuthorName(entry.name);
    if (!normalizedName) continue;
    const author = await prisma.author.upsert({
      where: { normalizedName },
      update: { name: entry.name },
      create: { name: entry.name, normalizedName },
    });
    connects.push({ id: author.id });
  }
  if (connects.length > 0) {
    await prisma.book.update({ where: { id: book.id }, data: { authors: { set: connects } } });
  }

  return { book, created: true, reason: "created" };
}

async function purgeStaleBooks() {  const currentYear = new Date().getFullYear();
  const cutoffYear = currentYear - MAX_BOOK_AGE_YEARS;

  // KOHA (CSPC_LIBRARY) is the primary source (keep from 2015) — never purge it here.
  // Only purge supplementary sources older than 5 years.
  const deleted = await prisma.$executeRaw`
    DELETE FROM "book"
    WHERE "publishYear" < ${cutoffYear}
      AND NOT ("sourceTags" @> '["CSPC_LIBRARY"]'::jsonb)
  `;

  if (deleted > 0) {
    console.log(`[bookSync] Purged ${deleted} supplementary books older than ${MAX_BOOK_AGE_YEARS} years (pre-${cutoffYear}); KOHA retained`);
  }

  return deleted;
}

async function findExistingBook(rawBook) {
  if (!rawBook?.title && !rawBook?.isbn13 && !rawBook?.isbn10) return null;
  const isbn13 = rawBook.isbn13 || null;
  const isbn10 = rawBook.isbn10 || null;
  const openLibraryKey = rawBook.openLibraryKey || null;
  const isCspc = Array.isArray(rawBook.sourceTags) && rawBook.sourceTags.includes(CSPC_TAG);
  const biblioId = rawBook.rawData?.biblioId;

  // Same identity rule as upsertBook: a CSPC biblio id is authoritative, so a
  // row that does not carry it must never be returned by a title/ISBN match.
  // Otherwise the enrichment loop would treat a different book's row as this
  // one's "existing" data and the write would fuse them.
  if (isCspc && biblioId != null && biblioId !== "") {
    return await findCspcBookByBiblioId(biblioId);
  }

  return await prisma.book.findFirst({
    where: {
      ...(isCspc ? { sourceTags: { array_contains: CSPC_TAG } } : {}),
      OR: [
        isbn13 ? { isbn13 } : undefined,
        isbn10 ? { isbn10 } : undefined,
        !isCspc && openLibraryKey ? { openLibraryKey } : undefined,
        rawBook.title ? { title: rawBook.title } : undefined,
      ].filter(Boolean),
    },
    select: {
      id: true,
      description: true,
      publishYear: true,
      isbn13: true,
      isbn10: true,
      publisher: true,
      rawData: true,
    },
  });
}

module.exports = { upsertBook, createBookIfAbsent, purgeStaleBooks, findExistingBook, findCspcBookByBiblioId, BROKEN_OAPEN_URL_RE, CSPC_TAG };
