const { embedTexts } = require("../../book-lookup/infrastructure/embedding.model");
const {
  findBooksMissingEmbeddings,
  updateBookEmbedding,
} = require("../../book-lookup/embedding.repository");
const { DEFAULT_EMBEDDING_MODEL } = require("../../book-lookup/utils/constants");
const { createSyncJob, finishSyncJob } = require("../syncJob.repository");

async function backfillEmbeddings({ batchSize = 50, allowedTags = null } = {}) {
  let totalEmbedded = 0;
  let idleRounds = 0;

  while (true) {
    const books = await findBooksMissingEmbeddings(batchSize, allowedTags);
    if (books.length === 0) break;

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

    if (embedded === 0) {
      idleRounds += 1;
      if (idleRounds >= 3) {
        console.warn(
          `[bookSync] Embedding backfill made no progress for ${idleRounds} rounds, stopping`,
        );
        break;
      }
    } else {
      idleRounds = 0;
    }
    totalEmbedded += embedded;
  }

  return { booksEmbedded: totalEmbedded };
}

module.exports = { backfillEmbeddings };
