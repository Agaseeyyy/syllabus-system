const { prisma } = require("./db");

/**
 * Fire-and-forget audit log writer.
 * Never throws — callers must not fail the request if audit fails.
 * @param {import("express").Request} req
 * @param {string} action e.g. "UPDATE_AI_CONFIG"
 * @param {string} entityType e.g. "ai-config"
 * @param {string} entityId
 * @param {object} [metadata] — will be JSON-stringified safely, secrets must not be passed
 */
async function audit(req, action, entityType, entityId, metadata) {
  try {
    let safeMeta = null;
    if (metadata) {
      // prevent circular / buffer pollution; strip secrets by caller contract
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
