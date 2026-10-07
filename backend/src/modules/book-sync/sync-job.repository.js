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

// In-run progress tick so monitors can watch counters move while status is RUNNING.
async function updateSyncJobProgress(jobId, { recordsFetched, recordsCreated, recordsUpdated, recordsFailed, metadata }) {
  const data = {
    ...(recordsFetched !== undefined ? { recordsFetched } : {}),
    ...(recordsCreated !== undefined ? { recordsCreated } : {}),
    ...(recordsUpdated !== undefined ? { recordsUpdated } : {}),
    ...(recordsFailed !== undefined ? { recordsFailed } : {}),
    ...(metadata !== undefined ? { metadata } : {}),
  };
  return prisma.bookSyncJob.update({
    where: { id: jobId },
    data,
  });
}

/**
 * Ask a RUNNING job to stop at its next page boundary. Cooperative cancel:
 * the owning worker polls isCancelRequested and finishes the job as
 * CANCELLED itself, so counters and the sweep cursor stay consistent.
 * Returns false when the job is no longer RUNNING.
 */
async function requestCancelJob(jobId) {
  const { count } = await prisma.bookSyncJob.updateMany({
    where: { id: jobId, status: "RUNNING" },
    data: { status: "CANCEL_REQUESTED" },
  });
  return count === 1;
}

async function isCancelRequested(jobId) {
  const job = await prisma.bookSyncJob.findUnique({
    where: { id: jobId },
    select: { status: true },
  });
  return job?.status === "CANCEL_REQUESTED";
}

module.exports = { createSyncJob, updateSyncJobProgress, finishSyncJob, requestCancelJob, isCancelRequested };
