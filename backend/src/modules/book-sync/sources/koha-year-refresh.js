"use strict";

const { prisma } = require("../../../shared/lib/db");
const { SOURCE_TYPES } = require("../utils/constants");
const { createAdaptiveConcurrencyGate } = require("../utils/koha-concurrency");

const YEAR_REFRESH_BATCH_SIZE = 100;

function getBiblioId(book) {
  const metadataId = book.rawData?.biblioId;
  if (metadataId != null && String(metadataId).trim()) return String(metadataId).trim();

  for (const url of Array.isArray(book.sourceUrls) ? book.sourceUrls : []) {
    if (typeof url !== "string") continue;
    const id = url.match(/[?&]biblionumber=(\d+)/)?.[1];
    if (id) return id;
  }
  return null;
}

function getYearRefreshUpdate(book, detail) {
  if (!Number.isInteger(detail?.publishYear) || detail.publishYear < 1) return null;

  const rawData =
    book.rawData && typeof book.rawData === "object" && !Array.isArray(book.rawData)
      ? { ...book.rawData }
      : {};
  if (detail.publishYearSource) rawData.kohaPublishYearSource = detail.publishYearSource;

  return {
    publishYear: detail.publishYear,
    rawData,
    lastSyncedAt: new Date(),
  };
}

async function refreshMissingKohaYears(source, onProgress, shouldStop) {
  const books = await prisma.book.findMany({
    where: {
      publishYear: null,
      sourceTags: { array_contains: SOURCE_TYPES.CSPC_LIBRARY },
    },
    select: { id: true, rawData: true, sourceUrls: true },
  });

  const stats = {
    recordsSeen: books.length,
    recordsProcessed: 0,
    marcFetchAttempts: 0,
    marcYearResolved: 0,
    marcYearUnresolved: 0,
    recordsAlreadyResolved: 0,
  };
  const gate = createAdaptiveConcurrencyGate();

  for (let offset = 0; offset < books.length; offset += YEAR_REFRESH_BATCH_SIZE) {
    if (shouldStop && await shouldStop()) break;
    const batch = books.slice(offset, offset + YEAR_REFRESH_BATCH_SIZE);
    await Promise.all(batch.map(async (book) => {
      const biblioId = getBiblioId(book);
      if (!biblioId) {
        stats.marcYearUnresolved += 1;
        return;
      }

      stats.marcFetchAttempts += 1;
      await gate.acquire();
      let outcome = "fail";
      try {
        const detail = await source.getBiblioMarc(biblioId);
        if (detail) outcome = "ok";
        const data = getYearRefreshUpdate(book, detail);
        if (!data) {
          stats.marcYearUnresolved += 1;
          return;
        }

        const result = await prisma.book.updateMany({
          where: { id: book.id, publishYear: null },
          data,
        });
        if (result.count > 0) stats.marcYearResolved += 1;
        else stats.recordsAlreadyResolved += 1;
      } catch (error) {
        stats.marcYearUnresolved += 1;
        console.warn(`[bookSync] Koha year refresh failed for book ${book.id}: ${error?.message}`);
      } finally {
        gate.release(outcome);
      }
    }));

    stats.recordsProcessed += batch.length;
    console.log(
      `[bookSync] Koha missing-year refresh: ${stats.recordsProcessed}/${stats.recordsSeen} checked, ${stats.marcYearResolved} resolved, ${stats.marcYearUnresolved} unresolved`,
    );
    if (onProgress) await onProgress({ ...stats });
  }

  return stats;
}

module.exports = { getBiblioId, getYearRefreshUpdate, refreshMissingKohaYears };
