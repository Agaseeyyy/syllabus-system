const { SOURCE_TYPES, MAX_BOOK_AGE_YEARS, SUPPLEMENTARY_MAX_PER_COURSE } = require("../utils/constants");
const { deduplicateBooks } = require("../utils/book-sync.utils");
const { prisma } = require("../../../shared/lib/db");
const {
  findItemsBySubject,
  getItemMetadata,
  getItemBitstreams,
  getItemByHandle,
  mapOapenMetadata,
} = require("../clients/oapen.client");
const { upsertBook, BROKEN_OAPEN_URL_RE } = require("../book.repository");
const { createSyncJob, finishSyncJob } = require("../sync-job.repository");

async function syncBooksFromOapen({ queries = [] } = {}) {
  const job = await createSyncJob(SOURCE_TYPES.OAPEN);
  let fetched = 0;
  let created = 0;
  let updated = 0;
  let failed = 0;
  const books = [];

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
    let deduped = deduplicateBooks(rawBooks);
    // Supplementary cap: 5-8 per course (KOHA primary)
    const queryCountForCap = queries.length > 0 ? queries.length : 1;
    const maxSupplementary = queryCountForCap * SUPPLEMENTARY_MAX_PER_COURSE;
    if (deduped.length > maxSupplementary) {
      console.log(`[bookSync] OAPEN cap reached per-course (5-8/course, ${queryCountForCap} queries) — trimming ${deduped.length} -> ${maxSupplementary}`);
      deduped = deduped.slice(0, maxSupplementary);
    }
    const currentYear = new Date().getFullYear();

    for (const raw of deduped) {
      if (raw.publishYear && raw.publishYear < currentYear - MAX_BOOK_AGE_YEARS) continue;
      try {
        raw.sourceTags = ["OAPEN"];
        const { created: isNew } = await upsertBook(raw);
        if (isNew) created += 1;
        else updated += 1;
        books.push({ title: raw.title, authors: raw.authors, sourceUrls: raw.sourceUrls });
      } catch {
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

  return { jobId: job.id, fetched, created, updated, failed, books };
}

function extractOapenHandle(book) {
  const candidates = [book.rawData?.oapenId, ...(book.sourceUrls || [])];
  for (const c of candidates) {
    if (typeof c !== "string") continue;
    const m = c.match(/20\.500\.12657\/\d+/);
    if (m) return m[0];
  }
  return null;
}

async function stampRemapped(bookId, raw) {
  await prisma.book.update({
    where: { id: bookId },
    data: { rawData: { ...raw, oapenRemappedAt: new Date().toISOString() } },
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// OAPEN rate-limits bursts (429s observed past ~45 rapid requests): pace
// calls, retry rate-limits, and never stamp retryable failures as done.
async function fetchOapenItem(handle) {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const item = await getItemByHandle(handle);
      if (!item?.uuid) return null;
      const [meta, bits] = await Promise.all([
        getItemMetadata(item.uuid),
        getItemBitstreams(item.uuid),
      ]);
      return { meta, bits };
    } catch (err) {
      lastErr = err;
      if (err?.status === 429 && attempt < 2) {
        await sleep(5000 * (attempt + 1));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

function hasRetrieveUrl(book) {
  return (book.sourceUrls || []).some(
    (u) => typeof u === "string" && u.includes("rest/bitstreams"),
  );
}

// Repair stored OAPEN rows mapped before the bitstream-URL fix: resolve the
// handle via the OAPEN API and rewrite source URLs with the fixed mapper.
async function remapOapenSourceUrls({ batchSize = 20 } = {}) {
  let remapped = 0;
  let skip = 0;

  while (true) {
    const books = await prisma.book.findMany({
      where: { sourceTags: { array_contains: "OAPEN" } },
      orderBy: { id: "asc" },
      take: batchSize,
      skip,
    });
    if (books.length === 0) break;

    for (const book of books) {
      const raw = book.rawData && typeof book.rawData === "object" ? book.rawData : {};
      if (raw.oapenRemappedAt && hasRetrieveUrl(book)) continue;
      try {
        const handle = extractOapenHandle({ ...book, rawData: raw });
        if (!handle) {
          await stampRemapped(book.id, raw);
          continue;
        }
        const fetched = await fetchOapenItem(handle);
        if (!fetched) {
          await stampRemapped(book.id, raw);
          continue;
        }
        const { meta, bits } = fetched;
        const mapped = mapOapenMetadata(meta, bits);
        if (!mapped) {
          await stampRemapped(book.id, raw);
          continue;
        }
        const merged = [
          ...new Set([
            ...(mapped.sourceUrls || []),
            ...(book.sourceUrls || []).filter((u) => !BROKEN_OAPEN_URL_RE.test(u)),
          ]),
        ];
        await prisma.book.update({
          where: { id: book.id },
          data: {
            sourceUrls: merged,
            description: book.description || mapped.description,
            rawData: { ...raw, oapenRemappedAt: new Date().toISOString() },
          },
        });
        remapped += 1;
        console.log(`[bookSync] Remapped OAPEN URLs for "${book.title}"`);
      } catch (err) {
        const status = err?.status;
        if (status && status !== 429 && status >= 400 && status < 500) {
          try {
            await stampRemapped(book.id, raw);
          } catch {}
        } else {
          console.warn(
            `[bookSync] OAPEN remap deferred for "${book.title}" (will retry):`,
            err.message,
          );
        }
      }
      await sleep(2000);
    }
    skip += books.length;
  }

  return { booksRemapped: remapped };
}

module.exports = { syncBooksFromOapen, remapOapenSourceUrls };
