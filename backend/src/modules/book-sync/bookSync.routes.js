const { Router } = require("express");
const { runNightlySync } = require("./book-sync.job");
const { AppError } = require("../../shared/utils/AppError");

const router = Router();

router.get("/status", async (req, res) => {
  const { prisma } = require("../../shared/lib/db");
  const total = await prisma.book.count();
  const withEmb = await prisma.book.findFirst({ where: { embeddedAt: { not: null } } }).then(r => !!r);
  const lastJobs = await prisma.bookSyncJob.findMany({ take: 5, orderBy: { startedAt: "desc" } });
  res.json({ ok: true, totalBooks: total, hasEmbeddings: withEmb, recentJobs: lastJobs });
});

router.post("/trigger", async (req, res, next) => {
  try {
    if (req.body?.sourceType === "embeddings") {
      const { backfillEmbeddings } = require("./embeddings/embeddingBackfill");
      const result = await backfillEmbeddings({ batchSize: 50 });
      return res.json({ ok: true, message: "Embedding backfill completed", result });
    }
    const result = await runNightlySync();
    res.json({ ok: true, message: "Sync triggered", result });
  } catch (err) {
    next(new AppError(err.message, 500));
  }
});

module.exports = router;
