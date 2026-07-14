const { prisma } = require("../../config/db");
const { AppError } = require("../../utils/AppError");
const { SOURCE_TYPES, MAX_BOOK_AGE_YEARS } = require("./utils/constants");
const {
  deduplicateBooks,
  buildSearchQueriesFromCourses,
  mergeSourceTags,
  normalizeAuthorName,
} = require("./utils/bookSync.utils");
const {
  searchOpenAlex,
} = require("./utils/openalex.client");
const {
  findItemsBySubject,
  getItemMetadata,
  getItemBitstreams,
  mapOapenMetadata,
} = require("./utils/oapen.client");
const {
  resolveOfficialLibrarySource,
} = require("./utils/koha.adapter");
const { embedTexts } = require("../book-lookup/infrastructure/embedding.model");
const {
  findBooksMissingEmbeddings,
  updateBookEmbedding,
} = require("../book-lookup/embedding.repository");
const { generateKeywords } = require("./integrations/keyword-generator");
const { ingestBookContent } = require("../book-lookup/infrastructure/rag");
const { fetchWithTimeout, extractDescriptionFromHtml, extractViaBrowser } = require("../book-lookup/integrations/content-scraper");

const {
  DEFAULT_EMBEDDING_MODEL,
} = require("../book-lookup/utils/constants");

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

async function createSyncJob(sourceType, metadata = {}) {
  return prisma.bookSyncJob.create({
    data: {
      sourceType,
      status: "RUNNING",
      metadata,
    },
  });
}

async function finishSyncJob(jobId, { status, recordsFetched, recordsCreated, recordsUpdated, recordsFailed, errorMessage, metadata }) {
  return prisma.bookSyncJob.update({
    where: { id: jobId },
    data: {
      status,
      finishedAt: new Date(),
      recordsFetched: recordsFetched ?? 0,
      recordsCreated: recordsCreated ?? 0,
      recordsUpdated: recordsUpdated ?? 0,
      recordsFailed: recordsFailed ?? 0,
      errorMessage: errorMessage || null,
      metadata: metadata || undefined,
    },
  });
}

async function syncBooksFromOpenAlex({ queries = [], limitPerQuery = 25 } = {}) {
  const job = await createSyncJob(SOURCE_TYPES.OPEN_ALEX);
  let fetched = 0;
  let created = 0;
  let updated = 0;
  let failed = 0;

  try {
    const rawBooks = [];
    const currentYear = new Date().getFullYear();
    const yearFilter = `${currentYear - MAX_BOOK_AGE_YEARS}-${currentYear}`;

    for (const query of queries) {
      try {
        const result = await searchOpenAlex(query, {
          limit: limitPerQuery,
          publicationYear: yearFilter,
        });
        for (const book of result.works || []) {
          rawBooks.push(book);
        }
      } catch (err) {
        console.warn(
          `[bookSync] OpenAlex search failed for "${query}":`,
          err?.message,
        );
      }
    }
    fetched = rawBooks.length;

    const deduped = deduplicateBooks(rawBooks);

    for (const raw of deduped) {
      try {
        raw.sourceTags = ["OPEN_ALEX"];
        const { created: isNew } = await upsertBook(raw);
        if (isNew) created += 1;
        else updated += 1;
      } catch (err) {
        failed += 1;
        console.warn(
          `[bookSync] upsert failed for "${raw?.title}":`,
          err?.message,
        );
      }
    }

    await finishSyncJob(job.id, {
      status: "COMPLETED",
      recordsFetched: fetched,
      recordsCreated: created,
      recordsUpdated: updated,
      recordsFailed: failed,
    });
  } catch (err) {
    await finishSyncJob(job.id, {
      status: "FAILED",
      recordsFetched: fetched,
      recordsCreated: created,
      recordsUpdated: updated,
      recordsFailed: failed,
      errorMessage: err?.message ?? "Unknown error",
    });
    throw err;
  }

  return { jobId: job.id, fetched, created, updated, failed };
}

async function syncBooksFromOapen({ limitPerCollection = 10 } = {}) {
  const job = await createSyncJob(SOURCE_TYPES.OAPEN);
  let fetched = 0;
  let created = 0;
  let updated = 0;
  let failed = 0;

  try {
    const items = await findItemsBySubject("Computer Science", { limit: 100 });
    const rawBooks = [];

    for (const item of items) {
      try {
        const meta = await getItemMetadata(item.uuid);
        const bits = await getItemBitstreams(item.uuid);
        const book = mapOapenMetadata(meta, bits);
        if (book) rawBooks.push(book);
      } catch (_) {}
    }

    fetched = rawBooks.length;
    const deduped = deduplicateBooks(rawBooks);
    const currentYear = new Date().getFullYear();

    for (const raw of deduped) {
      if (raw.publishYear && raw.publishYear < currentYear - MAX_BOOK_AGE_YEARS) continue;
      try {
        raw.sourceTags = ["OAPEN"];
        const { created: isNew } = await upsertBook(raw);
        if (isNew) created += 1;
        else updated += 1;
      } catch (err) {
        failed += 1;
      }
    }

    await finishSyncJob(job.id, {
      status: "COMPLETED",
      recordsFetched: fetched,
      recordsCreated: created,
      recordsUpdated: updated,
      recordsFailed: failed,
    });
  } catch (err) {
    await finishSyncJob(job.id, {
      status: "FAILED",
      recordsFetched: fetched,
      recordsCreated: created,
      recordsUpdated: updated,
      recordsFailed: failed,
      errorMessage: err?.message ?? "Unknown error",
    });
    throw err;
  }

  return { jobId: job.id, fetched, created, updated, failed };
}

async function syncBooksFromOfficialLibrary({ queries = [], limitPerQuery = 10 } = {}) {
  const source = resolveOfficialLibrarySource();
  const job = await createSyncJob(SOURCE_TYPES.CSPC_LIBRARY);

  if (!source) {
    await finishSyncJob(job.id, {
      status: "SKIPPED",
      errorMessage: "OFFICIAL_LIBRARY_URL is not set",
    });
    return { jobId: job.id, skipped: true };
  }

  let fetched = 0;
  let created = 0;
  let updated = 0;
  let failed = 0;

  try {
    const rawBooks = [];
    for (const query of queries) {
      try {
        const results = await source.searchBooks(query, limitPerQuery);
        for (const raw of results || []) rawBooks.push(raw);
      } catch (err) {
        console.warn(
          `[bookSync] Official library search failed for "${query}":`,
          err?.message,
        );
      }
    }
    fetched = rawBooks.length;

    const deduped = deduplicateBooks(rawBooks);
    const currentYear = new Date().getFullYear();
    const filtered = deduped.filter((book) => {
      if (!book.publishYear) return true;
      return book.publishYear >= currentYear - MAX_BOOK_AGE_YEARS;
    });

    for (const raw of filtered) {
      try {
        if ((!raw.description || !raw.isbn13) && raw.sourceUrls?.length > 0) {
          try {
            const url = raw.sourceUrls[0];
            const bibMatch = url.match(/biblionumber=(\d+)/);
            if (bibMatch) {
              const detail = await source.getBook(bibMatch[1]);
              if (detail?.description) raw.description = detail.description;
              if (detail?.isbn13) raw.isbn13 = detail.isbn13;
              if (detail?.isbn10) raw.isbn10 = detail.isbn10;
            }
          } catch (_) {}
        }
        const { created: isNew } = await upsertBook(raw);
        if (isNew) created += 1;
        else updated += 1;
      } catch (err) {
        failed += 1;
      }
    }

    await finishSyncJob(job.id, {
      status: "COMPLETED",
      recordsFetched: fetched,
      recordsCreated: created,
      recordsUpdated: updated,
      recordsFailed: failed,
    });
  } catch (err) {
    await finishSyncJob(job.id, {
      status: "FAILED",
      recordsFetched: fetched,
      recordsCreated: created,
      recordsUpdated: updated,
      recordsFailed: failed,
      errorMessage: err?.message ?? "Unknown error",
    });
    throw err;
  }

  return { jobId: job.id, fetched, created, updated, failed };
}

const { searchDuckDuckGo, fetchPageContent } = require("./utils/duckduckgo.client");

async function enrichBooksWithSearch({ batchSize = 20, concurrency = 3 } = {}) {
  const allBooks = await prisma.book.findMany({
    where: {
      sourceTags: { equals: ["CSPC_LIBRARY"] },
    },
    include: { authors: { select: { name: true } } },
    take: batchSize * 3,
  });

  const books = allBooks.filter((b) => {
    const desc = b.description || "";
    if (desc.length < 200) return true;
    if (desc.match(/^[\d\w\s,;:.\-\/]+pages/i)) return true;
    return false;
  });

  if (books.length === 0) return { booksEnriched: 0 };

  let enriched = 0;
  let idx = 0;

  function parseBookInfo(book) {
    const titlePart = book.title?.split("/")[0]?.trim() || book.title;
    const authorPart = book.title?.split("/")[1]?.trim() || "";
    const authorFromDb = book.authors?.map((a) => a.name).join(", ") || "";
    const author = authorFromDb || authorPart.split(",")[0]?.trim() || "";
    return { title: titlePart, author };
  }

  function isRelevantContent(content, book) {
    if (!content) return false;
    const lower = content.toLowerCase();

    if (book.isbn13 && content.includes(book.isbn13)) return true;
    if (book.isbn10 && content.includes(book.isbn10)) return true;

    const { title, author } = parseBookInfo(book);

    const titleWords = title.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
    const titleMatchCount = titleWords.filter((w) => lower.includes(w)).length;
    const titleRelevant = titleMatchCount >= Math.ceil(titleWords.length * 0.7);

    if (author) {
      const authorWords = author.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      const authorMatchCount = authorWords.filter((w) => lower.includes(w)).length;
      const authorRelevant = authorMatchCount >= Math.ceil(authorWords.length * 0.5);
      return titleRelevant && authorRelevant;
    }

    return titleRelevant;
  }

  async function processNext() {
    while (idx < books.length) {
      const book = books[idx++];
      try {
        const { title, author } = parseBookInfo(book);

        const queries = [
          `"${title}" ${author} description`,
          `"${title}" ${author} summary`,
          `"${title}" ${author} overview`,
        ];

        let content = "";
        const skipDomains = ["amazon.com", "amazon.co", "barnesandnoble.com", "ebay.com"];

        for (const query of queries) {
          if (content.length > 3000) break;
          const results = await searchDuckDuckGo(query, { limit: 3 });
          for (const r of results) {
            if (!r.url || content.length > 5000) break;
            if (r.url.includes("duckduckgo.com")) continue;
            if (skipDomains.some((d) => r.url.includes(d))) continue;

            if (r.snippet && r.snippet.length > 100) {
              if (isRelevantContent(r.snippet, book)) {
                content += r.snippet + "\n\n";
              }
            }

            if (content.length < 3000) {
              try {
                const page = await fetchPageContent(r.url);
                if (page?.content && page.content.length > 200) {
                  if (isRelevantContent(page.content, book)) {
                    content += page.content.substring(0, 3000) + "\n\n";
                  }
                }
              } catch (_) {}
            }
          }
        }

        if (content.length > 100) {
          const truncated = content.substring(0, 10000);
          await prisma.book.update({
            where: { id: book.id },
            data: { description: truncated },
          });
          enriched += 1;
          console.log(`[bookSync] Enriched "${book.title}" with ${truncated.length} chars`);
        }
      } catch (err) {
        console.warn(`[bookSync] Search enrichment failed for "${book.title}":`, err.message);
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, books.length) }, () => processNext());
  await Promise.all(workers);

  return { booksEnriched: enriched };
}

async function rechunkBooksWithShortContent({ batchSize = 20, minChunkTokens = 100 } = {}) {
  const books = await prisma.book.findMany({
    where: {
      sourceTags: { equals: ["CSPC_LIBRARY"] },
    },
    include: { chunks: { select: { id: true, tokenCount: true } } },
    take: batchSize,
  });

  const toRechunk = books.filter((b) => {
    const totalTokens = b.chunks.reduce((a, c) => a + c.tokenCount, 0);
    return totalTokens < minChunkTokens;
  });

  if (toRechunk.length === 0) return { booksRechunked: 0 };

  let rechunked = 0;
  for (const book of toRechunk) {
    try {
      await prisma.bookChunk.deleteMany({ where: { bookId: book.id } });
      const result = await ingestBookContent(book.id, [], book.description);
      if (result.chunksCreated > 0) {
        rechunked += 1;
        console.log(`[bookSync] Rechunked "${book.title}" → ${result.chunksCreated} chunks`);
      }
    } catch (err) {
      console.warn(`[bookSync] Rechunk failed for "${book.title}":`, err.message);
    }
  }

  return { booksRechunked: rechunked };
}

async function ingestContentForBooks({ batchSize = 50, concurrency = 3 } = {}) {
  const books = await prisma.book.findMany({
    where: {
      chunks: { none: {} },
      OR: [
        { description: { not: null } },
        { sourceUrls: { not: [] } },
      ],
    },
    take: batchSize,
  });

  if (books.length === 0) return { booksIngested: 0 };

  let ingested = 0;
  let idx = 0;

  async function processNext() {
    while (idx < books.length) {
      const book = books[idx++];
      try {
        const result = await ingestBookContent(
          book.id,
          book.sourceUrls || [],
          book.description,
        );
        if (result.chunksCreated > 0) {
          ingested += 1;
          console.log(`[bookSync] Ingested ${result.chunksCreated} chunks for "${book.title}"`);
        }
      } catch (err) {
        console.warn(`[bookSync] Content ingestion failed for "${book.title}":`, err.message);
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, books.length) }, () => processNext());
  await Promise.all(workers);

  return { booksIngested: ingested };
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

async function backfillDescriptions({ batchSize = 20, concurrency = 5 } = {}) {
  const books = await prisma.book.findMany({
    where: {
      description: null,
      sourceUrls: { not: [] },
    },
    take: batchSize,
  });

  if (books.length === 0) return { descriptionsBackfilled: 0 };

  let updated = 0;
  let idx = 0;

  async function processNext() {
    while (idx < books.length) {
      const book = books[idx++];
      const urls = (book.sourceUrls || []).filter((u) => !u.includes("handle.net"));

      for (const url of urls) {
        try {
          let html = null;

          try {
            const response = await fetchWithTimeout(url, { timeout: 15000 });
            const contentType = response.headers.get("content-type") || "";
            if (contentType.includes("text/html")) {
              html = await response.text();
              if (html.length < 5000 && /challenge|captcha|bot|cookie/i.test(html)) {
                html = null;
              }
            }
          } catch (_) {}

          if (html && !extractDescriptionFromHtml(html)) {
            html = null;
          }

          if (!html) {
            const result = await extractViaBrowser(url).catch(() => null);
            html = result?.rawHtml;
          }

          if (html) {
            const desc = extractDescriptionFromHtml(html);
            if (desc && desc.length > 50) {
              await prisma.book.update({
                where: { id: book.id },
                data: { description: desc },
              });
              console.log(`[bookSync] Backfilled description for "${book.title}" (${desc.length} chars)`);
              updated += 1;
              break;
            }
          }
        } catch (_) {}
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, books.length) }, () => processNext());
  await Promise.all(workers);

  return { descriptionsBackfilled: updated };
}

async function runBookSync({ sourceTypes = [SOURCE_TYPES.OPEN_ALEX], queries } = {}) {
  await purgeStaleBooks();

  let finalQueries = queries;
  if (!finalQueries || finalQueries.length === 0) {
    const courses = await prisma.courses.findMany({
      select: { title: true, courseCode: true },
    });

    try {
      finalQueries = await generateKeywords(courses);
      console.log(`[bookSync] Generated ${finalQueries.length} search keywords from ${courses.length} courses`);
    } catch (err) {
      console.warn(`[bookSync] AI keyword generation failed, falling back to course titles:`, err?.message);
      finalQueries = buildSearchQueriesFromCourses(courses);
    }
  }

  const results = [];
  for (const sourceType of sourceTypes) {
    if (sourceType === SOURCE_TYPES.OPEN_ALEX) {
      results.push(
        await syncBooksFromOpenAlex({ queries: finalQueries }),
      );
    } else if (sourceType === SOURCE_TYPES.OAPEN) {
      results.push(
        await syncBooksFromOapen(),
      );
    } else if (sourceType === SOURCE_TYPES.CSPC_LIBRARY) {
      results.push(
        await syncBooksFromOfficialLibrary({ queries: finalQueries }),
      );
    } else {
      console.warn(`[bookSync] Unknown source type: ${sourceType}`);
    }
  }

  const descResult = await backfillDescriptions({ batchSize: 50 });
  const searchResult = await enrichBooksWithSearch({ batchSize: 20 });
  const rechunkResult = await rechunkBooksWithShortContent({ batchSize: 20 });
  const embeddingResult = await backfillEmbeddings({ batchSize: 50 });
  const contentResult = await ingestContentForBooks({ batchSize: 10 });

  return { syncResults: results, descResult, searchResult, rechunkResult, embeddingResult, contentResult };
}

async function backfillEmbeddings({ batchSize = 50 } = {}) {
  const books = await findBooksMissingEmbeddings(batchSize);
  if (books.length === 0) {
    return { booksEmbedded: 0 };
  }

  const texts = books.map((b) =>
    [b.title, b.subtitle, b.description].filter(Boolean).join("\n"),
  );

  const job = await createSyncJob("EMBEDDING_BACKFILL", { phase: "EMBEDDING", batchSize });

  let embedded = 0;
  try {
    const vectors = await embedTexts(texts);
    for (let i = 0; i < books.length; i += 1) {
      try {
        await updateBookEmbedding(books[i].id, vectors[i], DEFAULT_EMBEDDING_MODEL);
        embedded += 1;
      } catch (err) {
        console.warn(
          `[bookSync] embedding update failed for book ${books[i].id}:`,
          err?.message,
        );
      }
    }
    await finishSyncJob(job.id, {
      status: "COMPLETED",
      recordsUpdated: embedded,
      metadata: { phase: "EMBEDDING", booksEmbedded: embedded },
    });
  } catch (err) {
    await finishSyncJob(job.id, {
      status: "FAILED",
      recordsUpdated: embedded,
      errorMessage: err?.message ?? "Unknown error",
      metadata: { phase: "EMBEDDING", booksEmbedded: embedded },
    });
    throw err;
  }

  return { booksEmbedded: embedded };
}

module.exports = {
  syncBooksFromOpenAlex,
  syncBooksFromOapen,
  syncBooksFromOfficialLibrary,
  runBookSync,
  backfillEmbeddings,
  backfillDescriptions,
  purgeStaleBooks,
  ingestContentForBooks,
  enrichBooksWithSearch,
  rechunkBooksWithShortContent,
};
