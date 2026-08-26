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

async function updateSyncJobProgress(jobId, { recordsFetched = 0, recordsCreated = 0, recordsUpdated = 0, recordsFailed = 0 } = {}) {
  return prisma.bookSyncJob.update({
    where: { id: jobId },
    data: { recordsFetched, recordsCreated, recordsUpdated, recordsFailed },
  });
}

module.exports = { createSyncJob, finishSyncJob, updateSyncJobProgress };
