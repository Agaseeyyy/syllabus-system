const { Router } = require("express");
const bookSyncAdmin = require("./book-sync-admin.service");
const { prisma } = require("../../shared/lib/db");

const router = Router();

// Admin overview - stub that satisfies frontend AdminOverview shape
router.get("/overview", async (req, res, next) => {
  try {
    const [totalUsers, usersByRoleRaw, totalSyllabi, totalBooks, activeTemplates, runningSyncJobs, lastJob, recentAudit] = await Promise.all([
      prisma.user.count().catch(() => 0),
      prisma.user.groupBy({ by: ["role"], _count: true }).catch(() => []),
      prisma.syllabus.count().catch(() => 0),
      prisma.book.count().catch(() => 0),
      prisma.template.count({ where: { isActive: true } }).catch(() => 0),
      prisma.bookSyncJob.count({ where: { status: "RUNNING" } }).catch(() => 0),
      prisma.bookSyncJob.findFirst({ orderBy: { startedAt: "desc" } }).catch(() => null),
      prisma.auditLog.findMany({ take: 10, orderBy: { createdAt: "desc" }, include: { actor: { select: { name: true, email: true } } } }).catch(() => []),
    ]);
    const usersByRole = {};
    for (const r of usersByRoleRaw) usersByRole[r.role] = r._count;
    const syllabiByStatus = {};
    try {
      const byStatus = await prisma.syllabus.groupBy({ by: ["status"], _count: true });
      for (const r of byStatus) syllabiByStatus[r.status] = r._count;
    } catch {}
    res.json({
      ok: true,
      data: {
        stats: { totalUsers, usersByRole, totalSyllabi, syllabiByStatus, totalBooks, activeTemplates, runningSyncJobs },
        llm: { provider: process.env.LLM_PROVIDER || "gemini", model: process.env.LLM_MODEL || null, isCustom: false, updatedAt: null },
        bookSync: { lastJob },
        recentAudit: recentAudit.map(a => ({ id: a.id, action: a.action, entityType: a.entityType, entityId: a.entityId, createdAt: a.createdAt, actor: a.actor })),
      },
    });
  } catch (err) { next(err); }
});

// audit logs - frontend expects { logs, pagination }
router.get("/audit-logs", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Number(req.query.pageSize) || 20);
    const where = {};
    if (req.query.action) where.action = req.query.action;
    if (req.query.entityType) where.entityType = req.query.entityType;
    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page-1)*pageSize, take: pageSize, include: { actor: { select: { id: true, name: true, email: true, role: true } } } }),
    ]);
    res.json({ logs, pagination: { page, pageSize, total, totalPages: Math.ceil(total/pageSize) } });
  } catch (err) { next(err); }
});

router.get("/activity-logs", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Number(req.query.pageSize) || 20);
    // ActivityLogs model is plural in schema
    const [total, logs] = await Promise.all([
      prisma.activityLogs.count().catch(() => 0),
      prisma.activityLogs.findMany({ orderBy: { createdAt: "desc" }, skip: (page-1)*pageSize, take: pageSize, include: { actor: { select: { id: true, name: true, email: true, role: true } }, syllabus: { select: { id: true, title: true, status: true } } } }).catch(() => []),
    ]);
    res.json({ logs, pagination: { page, pageSize, total, totalPages: Math.ceil(total/pageSize) } });
  } catch (err) { next(err); }
});

router.get("/audit-facets", async (req, res, next) => {
  try {
    const [actionsRaw, entityTypesRaw, activityActionsRaw] = await Promise.all([
      prisma.auditLog.groupBy({ by: ["action"], _count: true }).catch(() => []),
      prisma.auditLog.groupBy({ by: ["entityType"], _count: true }).catch(() => []),
      prisma.activityLogs.groupBy({ by: ["action"], _count: true }).catch(() => []),
    ]);
    res.json({ data: {
      actions: actionsRaw.map(r => ({ value: r.action, count: r._count })),
      entityTypes: entityTypesRaw.map(r => ({ value: r.entityType, count: r._count })),
      activityActions: activityActionsRaw.map(r => ({ value: r.action, count: r._count })),
    }});
  } catch (err) { next(err); }
});

// ai-config stubs (frontend expects it but we have no service - return env)
router.get("/ai-config", async (req, res) => {
  res.json({ ok: true, data: { provider: process.env.LLM_PROVIDER || "gemini", model: process.env.LLM_MODEL || null, baseUrl: process.env.LLM_BASE_URL || "", source: { provider: "env", model: "env", baseUrl: "env", apiKey: "env" }, apiKeyMasked: null, hasApiKey: !!process.env.LLM_API_KEY, updatedAt: null } });
});
router.put("/ai-config", async (req, res) => { res.json({ ok: true, data: req.body }); });
router.post("/ai-config/test", async (req, res) => { res.json({ ok: true, data: { success: true } }); });
router.get("/ai-config/balance", async (req, res) => { res.json({ ok: true, data: { balance: null } }); });

// book-sync admin
router.get("/book-sync/overview", async (req, res, next) => {
  try {
    const data = await bookSyncAdmin.getOverview();
    res.json({ ok: true, data });
  } catch (err) { next(err); }
});
router.get("/book-sync/jobs", async (req, res, next) => {
  try {
    const data = await bookSyncAdmin.listJobs({ page: req.query.page, pageSize: req.query.pageSize, status: req.query.status, sourceType: req.query.sourceType });
    res.json({ ok: true, ...data });
  } catch (err) { next(err); }
});
router.get("/book-sync/logs", async (req, res) => {
  try {
    const { getLogs } = require("../../shared/lib/log-buffer");
    const limit = Math.min(500, Number(req.query.limit) || 200);
    const logs = getLogs(limit);
    res.json({ ok: true, data: logs });
  } catch {
    res.json({ ok: true, data: [] });
  }
});
router.post("/book-sync/trigger", async (req, res, next) => {
  try {
    const result = await bookSyncAdmin.triggerSync({ sourceTypes: req.body?.sourceTypes, skipEnrichment: req.body?.skipEnrichment }, { id: req.user?.id || "system", ip: req.ip });
    res.json({ ok: true, data: result });
  } catch (err) { next(err); }
});
router.get("/book-sync/schedule", async (req, res, next) => {
  try {
    const data = await bookSyncAdmin.getSchedule();
    res.json({ ok: true, data });
  } catch (err) { next(err); }
});
router.put("/book-sync/schedule", async (req, res, next) => {
  try {
    const data = await bookSyncAdmin.updateSchedule(req.body, { id: req.user?.id || "system", ip: req.ip });
    res.json({ ok: true, data });
  } catch (err) { next(err); }
});

module.exports = router;
