"use strict";

const { prisma } = require("../../shared/lib/db");
const {
  CONFIG_ID,
  DEFAULT_CRON,
  DEFAULT_TIMEZONE,
  DEFAULT_DEPARTMENT,
  DEFAULT_LEVEL,
} = require("./sias.constants");

async function recordStatus(prismaClient, lastStatus, lastStats) {
  await prismaClient.siasSyncConfig.upsert({
    where: { id: CONFIG_ID },
    update: { lastRunAt: new Date(), lastStatus, lastStats },
    create: { id: CONFIG_ID, lastRunAt: new Date(), lastStatus, lastStats },
  });
}

/** Read-only status for the Courses-page sync card. */
async function getRpaSyncStatus({ prismaClient = prisma } = {}) {
  const [config, facultyCount, managedCourses, manualCourses] = await Promise.all([
    prismaClient.siasSyncConfig.findUnique({ where: { id: CONFIG_ID } }),
    prismaClient.siasFaculty.count(),
    prismaClient.courses.count({ where: { manualOverride: false } }),
    prismaClient.courses.count({ where: { manualOverride: true } }),
  ]);

  return {
    config: {
      enabled: config?.enabled ?? false,
      cronExpression: config?.cronExpression ?? DEFAULT_CRON,
      timezone: config?.timezone ?? DEFAULT_TIMEZONE,
      department: config?.department ?? DEFAULT_DEPARTMENT,
      level: config?.level ?? DEFAULT_LEVEL,
      lastFacultySyncAt: config?.lastFacultySyncAt ?? null,
      scopeCodes: config?.scopeCodes?.length ?? 0,
      scopePeriod: config?.scopePeriod ?? null,
      scopeDiscoveredAt: config?.scopeDiscoveredAt ?? null,
    },
    lastRunAt: config?.lastRunAt ?? null,
    lastStatus: config?.lastStatus ?? null,
    lastStats: config?.lastStats ?? null,
    facultyCount,
    managedCourses,
    manualCourses,
  };
}

module.exports = { recordStatus, getRpaSyncStatus };
