const { prisma } = require("../../shared/lib/db");

const AUDIT_ACTIONS = {
  SETTINGS_UPDATED: "SETTINGS_UPDATED",
  USER_ROLE_CHANGED: "USER_ROLE_CHANGED",
  USER_PROGRAM_ASSIGNED: "USER_PROGRAM_ASSIGNED",
  USER_SIAS_CODE_CHANGED: "USER_SIAS_CODE_CHANGED",
  BOOK_SYNC_TRIGGERED: "BOOK_SYNC_TRIGGERED",
  SYNC_SCHEDULE_UPDATED: "SYNC_SCHEDULE_UPDATED",
  LOGIN: "LOGIN",
  AI_CONFIG_UPDATED: "AI_CONFIG_UPDATED",
  AI_CONNECTION_TESTED: "AI_CONNECTION_TESTED",
};

async function recordAudit({ actorId, action, entityType, entityId, metadata, ip }) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: actorId || null,
        action,
        entityType,
        entityId: entityId || null,
        metadata: metadata || null,
        ip: ip || null,
      },
    });
  } catch (err) {
    console.warn("[audit] failed to record", action, err?.message);
  }
}

module.exports = { recordAudit, AUDIT_ACTIONS };
