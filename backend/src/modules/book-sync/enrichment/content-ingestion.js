const { prisma } = require("../../../shared/lib/db");
const { ingestBookContent, isWalledHost, DESCRIPTION_FIRST_MIN_CHARS } = require("../../book-lookup");
const { runBatched } = require("../utils/batch");
const { BROKEN_OAPEN_URL_RE } = require("../book.repository");

async function ingestContentForBooks({ batchSize = 50, concurrency = 3, allowedTags = null } = {}) {
  let totalIngested = 0;
  let idleRounds = 0;

  while (true) {
    const books = await prisma.book.findMany({
      where: {
        chunks: { none: {} },
        OR: [
          { description: { not: null } },
          { sourceUrls: { not: [] } },
        ],
        ...(allowedTags?.length
          ? {
              AND: [
                {
                  OR: allowedTags.map((t) => ({
                    sourceTags: { array_contains: t },
                  })),
                },
              ],
            }
          : {}),
      },
      orderBy: { id: "asc" },
      take: batchSize,
    });

    if (books.length === 0) break;

    let ingested = 0;
    let chunksWritten = 0;

    await runBatched(
      books,
      async (book) => {
        try {
          const result = await ingestBookContent(
            book.id,
            book.sourceUrls || [],
            book.description,
          );
          if (result.chunksCreated > 0) {
            ingested += 1;
            chunksWritten += result.chunksCreated;
          }
        } catch (err) {
          console.warn(`[bookSync] Content ingestion failed for "${book.title}":`, err.message);
        }
      },
      { concurrency },
    );
    // One line per round, not one per book (see rechunk summary above).
    if (ingested > 0) {
      console.log(`[bookSync] Ingestion round: ${ingested} book(s) → ${chunksWritten} chunks`);
    }
    if (ingested === 0) {
      idleRounds += 1;
      if (idleRounds >= 3) {
        console.warn(
          `[bookSync] Content ingestion made no progress for ${idleRounds} rounds, stopping (${books.length} books remain without chunks)`,
        );
        break;
      }
    } else {
      idleRounds = 0;
    }
    totalIngested += ingested;
  }

  return { booksIngested: totalIngested };
}

async function rechunkBooksWithShortContent({ batchSize = 20, minChunkTokens = 100, allowedTags = null } = {}) {
  let totalRechunked = 0;
  // Default scope preserves the legacy CSPC-only behavior; callers may widen it.
  const tagScope = allowedTags?.length ? allowedTags : ["CSPC_LIBRARY"];
  let skip = 0;

  while (true) {
    const books = await prisma.book.findMany({
      where: {
        OR: tagScope.map((t) => ({
          sourceTags: { array_contains: t },
        })),
      },
      include: { chunks: { select: { id: true, tokenCount: true } } },
      orderBy: { id: "asc" },
      take: batchSize,
      skip,
    });

    if (books.length === 0) break;

    const toRechunk = books.filter((b) => {
      const totalTokens = b.chunks.reduce((a, c) => a + c.tokenCount, 0);
      return totalTokens < minChunkTokens;
    });

    if (toRechunk.length === 0) {
      if (books.length < batchSize) break;
      skip += books.length;
      continue;
    }

    // One summary line per round, not one per book: a few hundred per-book
    // lines evicted the start of the sync from the 1,000-line in-memory buffer
    // before an admin could open the log viewer. Failures stay individual —
    // they are rare and worth seeing — but the routine churn is aggregated.
    let rechunked = 0;
    let kept = 0;
    let chunksWritten = 0;
    for (const book of toRechunk) {
      // Ingest before deleting: a book whose description is still blank would
      // otherwise lose its existing chunks and produce nothing.
      const before = book.chunks.length;
      try {
        const result = await ingestBookContent(book.id, [], book.description);
        if (result.chunksCreated > 0) {
          rechunked += 1;
          chunksWritten += result.chunksCreated;
        } else if (before > 0) {
          // Nothing usable to re-ingest: leave the stored chunks untouched.
          kept += 1;
        }
      } catch (err) {
        console.warn(`[bookSync] Rechunk failed for "${book.title}":`, err.message);
      }
    }
    console.log(
      `[bookSync] Rechunk round: ${rechunked} book(s) rechunked → ${chunksWritten} chunks, ${kept} kept unchanged`,
    );
    totalRechunked += rechunked;
    skip += books.length;
  }

  return { booksRechunked: totalRechunked };
}

function hasUpgradeCandidateUrls(sourceUrls = []) {
  return (sourceUrls || []).some(
    (u) =>
      typeof u === "string" &&
      u.startsWith("http") &&
      !u.includes("handle.net") &&
      !BROKEN_OAPEN_URL_RE.test(u) &&
      !isWalledHost(u),
  );
}

// Recall for pre-fix thin rows: re-fetch source URLs for books whose chunks
// never got past abstract scale. Requires a description safety net so a
// failed fetch can only reproduce the status quo, never downgrade.
async function upgradeThinBooks({ batchSize = 20, maxTokens = 500, allowedTags = null, concurrency = 4 } = {}) {
  let upgraded = 0;
  let skip = 0;

  while (true) {
    const books = await prisma.book.findMany({
      where: {
        ...(allowedTags?.length
          ? {
              OR: allowedTags.map((t) => ({
                sourceTags: { array_contains: t },
              })),
            }
          : {}),
      },
      include: { chunks: { select: { tokenCount: true } } },
      orderBy: { id: "asc" },
      take: batchSize,
      skip,
    });
    if (books.length === 0) break;

    const candidates = books.filter((book) => {
      const totalTokens = book.chunks.reduce((a, c) => a + (c.tokenCount || 0), 0);
      const desc = typeof book.description === "string" ? book.description.trim() : "";
      const raw = book.rawData && typeof book.rawData === "object" ? book.rawData : {};
      if (totalTokens >= maxTokens) return false;
      if (desc.length < DESCRIPTION_FIRST_MIN_CHARS) return false;
      if (raw.upgradeAttemptedAt) return false;
      if (!hasUpgradeCandidateUrls(book.sourceUrls)) return false;
      return true;
    });

    const before = upgraded;
    let chunksWritten = 0;
    await runBatched(
      candidates,
      async (book) => {
        const raw = book.rawData && typeof book.rawData === "object" ? book.rawData : {};
        try {
          const result = await ingestBookContent(book.id, book.sourceUrls || [], book.description, {
            forceFetch: true,
          });
          await prisma.book.update({
            where: { id: book.id },
            data: { rawData: { ...raw, upgradeAttemptedAt: new Date().toISOString() } },
          });
          if (result.chunksCreated > 0) {
            upgraded += 1;
            chunksWritten += result.chunksCreated;
          }
        } catch (err) {
          console.warn(`[bookSync] Upgrade failed for "${book.title}":`, err.message);
        }
      },
      { concurrency },
    );
    // One line per round, not one per book (see rechunk summary above).
    if (upgraded > before) {
      console.log(`[bookSync] Upgrade round: ${upgraded - before} book(s) → ${chunksWritten} chunks`);
    }

    skip += books.length;
  }

  return { booksUpgraded: upgraded };
}

module.exports = { ingestContentForBooks, rechunkBooksWithShortContent, upgradeThinBooks };
