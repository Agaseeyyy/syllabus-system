const { prisma } = require("../../shared/lib/db");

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

module.exports = { createSyncJob, finishSyncJob };
