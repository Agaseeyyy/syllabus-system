const { prisma } = require("../../shared/lib/db");
const { MAX_BOOK_AGE_YEARS } = require("./utils/constants");
const { mergeSourceTags, normalizeAuthorName } = require("./utils/bookSync.utils");

async function upsertBook(rawBook) {
  if (!rawBook?.title) return { book: null, created: false };

  const isbn13 = rawBook.isbn13 || null;
  const isbn10 = rawBook.isbn10 || null;
  const openLibraryKey = rawBook.openLibraryKey || null;

  const existing = await prisma.book.findFirst({
    where: {
      OR: [
        isbn13 ? { isbn13 } : undefined,
        isbn10 ? { isbn10 } : undefined,
        openLibraryKey ? { openLibraryKey } : undefined,
        { title: rawBook.title },
      ].filter(Boolean),
    },
  });

  const incomingTags = rawBook.sourceTags || [];
  const mergedTags = existing
    ? mergeSourceTags(existing.sourceTags || [], incomingTags)
    : incomingTags;

  const incomingUrls = rawBook.sourceUrls || [];
  const mergedUrls = existing
    ? [...new Set([...(existing.sourceUrls || []), ...incomingUrls])]
    : incomingUrls;

  const data = {
    title: rawBook.title,
    subtitle: rawBook.subtitle || null,
    description: rawBook.description || null,
    isbn10,
    isbn13,
    publishYear: rawBook.publishYear ?? null,
    publisher: rawBook.publisher || null,
    language: rawBook.language || null,
    coverUrl: rawBook.coverUrl || null,
    openLibraryKey,
    sourceTags: mergedTags,
    sourceUrls: mergedUrls,
    rawData: rawBook.rawData || null,
    lastSyncedAt: new Date(),
  };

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

async function purgeStaleBooks() {
  const currentYear = new Date().getFullYear();
  const cutoffYear = currentYear - MAX_BOOK_AGE_YEARS;

  const deleted = await prisma.book.deleteMany({
    where: {
      publishYear: { lt: cutoffYear },
    },
  });

  if (deleted.count > 0) {
    console.log(`[bookSync] Purged ${deleted.count} books older than ${MAX_BOOK_AGE_YEARS} years (pre-${cutoffYear})`);
  }

  return deleted.count;
}

async function findExistingBook(rawBook) {
  if (!rawBook?.title && !rawBook?.isbn13 && !rawBook?.isbn10) return null;
  const isbn13 = rawBook.isbn13 || null;
  const isbn10 = rawBook.isbn10 || null;
  const openLibraryKey = rawBook.openLibraryKey || null;

  return await prisma.book.findFirst({
    where: {
      OR: [
        isbn13 ? { isbn13 } : undefined,
        isbn10 ? { isbn10 } : undefined,
        openLibraryKey ? { openLibraryKey } : undefined,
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
    },
  });
}

module.exports = { upsertBook, purgeStaleBooks, findExistingBook };
