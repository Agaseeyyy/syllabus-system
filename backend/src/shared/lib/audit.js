const { prisma } = require("./db");

/**
 * Write an audit log entry asynchronously.
 * This function does not throw errors. Caller requests must not fail if audit logging fails.
 * @param {import("express").Request} req
 * @param {string} action e.g. "UPDATE_AI_CONFIG"
 * @param {string} entityType e.g. "ai-config"
 * @param {string} entityId
 * @param {object} [metadata] Safe JSON payload. Do not include secret values.
 */
async function audit(req, action, entityType, entityId, metadata) {
  try {
    let safeMeta = null;
    if (metadata) {
      // Prevent circular references and buffer pollution. Callers must omit secret values.
      safeMeta = JSON.parse(JSON.stringify(metadata));
    }
    await prisma.auditLog.create({
      data: {
        actorId: req.user?.id || null,
        action,
        entityType,
        entityId: String(entityId || ""),
        ip: req.ip || req.headers["x-forwarded-for"] || null,
        metadata: safeMeta,
      },
    });
  } catch (e) {
    console.error("[audit]", e.message);
  }
}

module.exports = { audit };
