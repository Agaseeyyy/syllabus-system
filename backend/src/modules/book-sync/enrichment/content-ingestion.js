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
            console.log(`[bookSync] Ingested ${result.chunksCreated} chunks for "${book.title}"`);
          }
        } catch (err) {
          console.warn(`[bookSync] Content ingestion failed for "${book.title}":`, err.message);
        }
      },
      { concurrency },
    );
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

    let rechunked = 0;
    for (const book of toRechunk) {
      // Ingest before deleting: a book whose description is still blank would
      // otherwise lose its existing chunks and produce nothing.
      const before = book.chunks.length;
      try {
        const result = await ingestBookContent(book.id, [], book.description);
        if (result.chunksCreated > 0) {
          rechunked += 1;
          console.log(`[bookSync] Rechunked "${book.title}" → ${result.chunksCreated} chunks`);
        } else if (before > 0) {
          // Nothing usable to re-ingest: leave the stored chunks untouched.
          console.warn(`[bookSync] Kept existing ${before} chunk(s) for "${book.title}" (nothing to rechunk)`);
        }
      } catch (err) {
        console.warn(`[bookSync] Rechunk failed for "${book.title}":`, err.message);
      }
    }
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
            console.log(`[bookSync] Upgraded "${book.title}" → ${result.chunksCreated} chunks`);
          }
        } catch (err) {
          console.warn(`[bookSync] Upgrade failed for "${book.title}":`, err.message);
        }
      },
      { concurrency },
    );

    skip += books.length;
  }

  return { booksUpgraded: upgraded };
}

module.exports = { ingestContentForBooks, rechunkBooksWithShortContent, upgradeThinBooks };
