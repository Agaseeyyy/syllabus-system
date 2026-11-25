const { Router } = require("express");
const bookSyncAdmin = require("./book-sync-admin.service");
const { prisma } = require("../../shared/lib/db");
const { runSiasSync, captureClient } = require("../sias");

const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");
const { audit } = require("../../shared/lib/audit");

const router = Router();
router.use(requireRole(ROLES.ADMIN));

// Admin overview - stub that satisfies frontend AdminOverview shape
router.get("/overview", async (req, res, next) => {
  try {
    const aiCfg = await require("./ai-config.service").get().catch(() => null);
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
        llm: { provider: aiCfg?.provider || process.env.LLM_PROVIDER || "gemini", model: aiCfg?.model || process.env.LLM_MODEL || null, isCustom: aiCfg?._row != null, updatedAt: aiCfg?.updatedAt || null },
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
    // ActivityLogs model is plural in schema. A syllabus carries no title of
    // its own; the label this table shows is the title of the course it's for.
    const [total, rows] = await Promise.all([
      prisma.activityLogs.count(),
      prisma.activityLogs.findMany({ orderBy: { createdAt: "desc" }, skip: (page-1)*pageSize, take: pageSize, include: { actor: { select: { id: true, name: true, email: true, role: true } }, syllabus: { select: { id: true, status: true, courses: { select: { title: true } } } } } }),
    ]);
    const logs = rows.map(({ syllabus, ...log }) => ({
      ...log,
      syllabus: syllabus && { id: syllabus.id, status: syllabus.status, title: syllabus.courses.title },
    }));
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

const aiConfigService = require("./ai-config.service");
const { recordAudit: recordAuditAi, AUDIT_ACTIONS: AUDIT_ACTIONS_AI } = require("./audit.service");

// ai-config - DB-backed with env fallback, DeepSeek/OpenRouter balance
router.get("/ai-config", async (req, res, next) => {
  try {
    const data = await aiConfigService.get();
    const { _rawApiKey, _row, ...publicData } = data; // eslint-disable-line no-unused-vars -- rest-omission strips secrets
    res.json({ ok: true, data: publicData });
  } catch (err) { next(err); }
});
// Update the AI config from a request body and return the public (secret-free) view.
async function updateAiConfigData(body) {
  const { provider, model, baseUrl, apiKey } = body || {};
  const data = await aiConfigService.update({ provider, model, baseUrl, apiKey });
  const { _rawApiKey, _row, ...publicData } = data; // eslint-disable-line no-unused-vars -- rest-omission strips secrets
  return publicData;
}

router.put("/ai-config", async (req, res, next) => {
  try {
    const { provider, model, baseUrl, apiKey } = req.body || {};
    const publicData = await updateAiConfigData(req.body);
    try { await recordAuditAi({ actorId: req.user?.id, action: AUDIT_ACTIONS_AI.AI_CONFIG_UPDATED, entityType: "ai_config", entityId: "default", metadata: { provider, model, baseUrl: !!baseUrl, hasApiKey: !!apiKey }, ip: req.ip }); } catch {}
    // shared audit (fire-and-forget, keys only — no secret values)
    try { await audit(req, "UPDATE_AI_CONFIG", "ai-config", "global", { keys: Object.keys(req.body || {}) }); } catch {}
    res.json({ ok: true, data: publicData });
  } catch (err) { next(err); }
});
router.patch("/ai-config", async (req, res, next) => {
  try {
    const { provider, model, baseUrl, apiKey } = req.body || {};
    const publicData = await updateAiConfigData(req.body);
    try { await recordAuditAi({ actorId: req.user?.id, action: AUDIT_ACTIONS_AI.AI_CONFIG_UPDATED, entityType: "ai_config", entityId: "default", metadata: { provider, model, baseUrl: !!baseUrl, hasApiKey: !!apiKey }, ip: req.ip }); } catch {}
    res.json({ ok: true, data: publicData });
  } catch (err) { next(err); }
});
router.post("/ai-config/test", async (req, res) => {
  try {
    const candidate = req.body || {};
    const hasCandidate = candidate.provider || candidate.model || candidate.baseUrl || candidate.apiKey;
    const result = await aiConfigService.testConnection(hasCandidate ? candidate : undefined);
    try { await recordAuditAi({ actorId: req.user?.id, action: AUDIT_ACTIONS_AI.AI_CONNECTION_TESTED || "AI_CONNECTION_TESTED", entityType: "ai_config", entityId: "default", metadata: { provider: result.provider || candidate.provider }, ip: req.ip }); } catch {}
    // frontend expects { ok:true, result: { ok, latencyMs, sample, model } }
    const latencyMs = result.latencyMs ?? 0;
    res.json({ ok: true, result: { ok: true, latencyMs, sample: result.sample || "pong", model: result.model, provider: result.provider } });
  } catch (err) {
    // return 200 with ok:false so frontend can show error, not 500
    res.json({ ok: false, error: err.message || String(err) });
  }
});
router.get("/ai-config/balance", async (req, res, next) => {
  try {
    const data = await aiConfigService.getBalance();
    res.json({ ok: true, data, result: data });
  } catch (err) { next(err); }
});

// book catalog - read-only browse of the rows the sync pipeline writes. The
// select deliberately omits `rawData` (a full upstream payload per row), the
// `description` long text, and the pgvector `embedding` column, which Prisma
// cannot serialize.
const BOOK_SORTS = {
  title: [{ title: "asc" }],
  // Newest acquisitions first is the useful default when no sort is given.
  publishYear: [{ publishYear: "desc" }, { title: "asc" }],
  chunkCount: [{ chunks: { _count: "desc" } }, { title: "asc" }],
  addedAt: [{ createdAt: "desc" }],
};

router.get("/books", async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Number(req.query.pageSize) || 20);
    const where = {};

    const q = (req.query.q || "").toString().trim();
    if (q) {
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { subtitle: { contains: q, mode: "insensitive" } },
        { publisher: { contains: q, mode: "insensitive" } },
        { isbn13: { contains: q } },
        { isbn10: { contains: q } },
        { authors: { some: { name: { contains: q, mode: "insensitive" } } } },
      ];
    }
    // sourceTags is a Json array of the SOURCE_TYPES values that contributed a
    // book; containment is how the enrichment jobs filter it elsewhere.
    if (req.query.source) where.sourceTags = { array_contains: String(req.query.source) };
    // Enrichment state: a null embeddedAt means the vector backfill has not
    // reached this book yet, which is what the "missing" filter is for.
    if (req.query.embedding === "embedded") where.embeddedAt = { not: null };
    else if (req.query.embedding === "missing") where.embeddedAt = null;

    const [field, direction] = String(req.query.sort || "").split(":");
    const sort = BOOK_SORTS[field]
      ? BOOK_SORTS[field].map((clause) => {
          const key = Object.keys(clause)[0];
          // Relation counts need the nested `_count` shape, so only flip the
          // direction for the field the sort column names.
          if (key === "chunks") return { chunks: { _count: direction === "asc" ? "asc" : "desc" } };
          return { [key]: direction === "asc" ? "asc" : "desc" };
        })
      : BOOK_SORTS.addedAt;

    const [total, books] = await Promise.all([
      prisma.book.count({ where }),
      prisma.book.findMany({
        where,
        orderBy: sort,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          title: true,
          subtitle: true,
          isbn13: true,
          publisher: true,
          publishYear: true,
          sourceTags: true,
          createdAt: true,
          embeddedAt: true,
          authors: { select: { id: true, name: true } },
          _count: { select: { chunks: true } },
        },
      }),
    ]);

    res.json({
      books: books.map(({ _count, ...book }) => ({ ...book, chunkCount: _count.chunks })),
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  } catch (err) { next(err); }
});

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
    const limit = Math.min(500, Number(req.query.lines) || Number(req.query.limit) || 200);
    const q = (req.query.q || "").toString().toLowerCase();
    const level = (req.query.level || "").toString().toLowerCase();
    let logs = getLogs(limit * 3);
    // map to frontend SyncLogLine { ts, level: info|warn|error, text }
    logs = logs.map(l => ({ ts: l.ts, level: l.level === "log" ? "info" : l.level, text: l.msg ?? l.text ?? "" }));
    if (q) logs = logs.filter(l => l.text.toLowerCase().includes(q));
    if (level) logs = logs.filter(l => l.level === level);
    logs = logs.slice(-limit);
    res.json({ ok: true, logs });
  } catch {
    res.json({ ok: true, logs: [] });
  }
});
router.post("/book-sync/trigger", async (req, res, next) => {
  try {
    const result = await bookSyncAdmin.triggerSync({ sourceTypes: req.body?.sourceTypes, skipEnrichment: req.body?.skipEnrichment, phases: req.body?.phases, fullSync: req.body?.fullSync === true, kohaStartPage: req.body?.kohaStartPage }, { id: req.user?.id || "system", ip: req.ip });
    try { await audit(req, "TRIGGER_BOOK_SYNC", "book-sync", "manual", { sourceTypes: req.body?.sourceTypes || null, skipEnrichment: !!req.body?.skipEnrichment, phases: req.body?.phases || null }); } catch {}
    res.json({ ok: true, data: result });
  } catch (err) { next(err); }
});
router.post("/book-sync/jobs/:id/cancel", async (req, res, next) => {
  try {
    const result = await bookSyncAdmin.cancelJob(req.params.id, { id: req.user?.id || "system", ip: req.ip });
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

// Preview or apply a captured SIAS subject-load payload. The payload comes
// from the SIAS UI because the REST /subject-load/ endpoint can be empty for
// accounts without a department. Preview performs no writes.
router.post("/sias/sync", async (req, res, next) => {
  const {
    period,
    payload,
    apply = false,
    createCourses = false,
    department,
    level,
  } = req.body ?? {};

  if (!period || typeof period !== "string") {
    return res.status(400).json({ ok: false, error: "period is required." });
  }
  if (!payload || typeof payload !== "object") {
    return res.status(400).json({ ok: false, error: "payload is required." });
  }

  try {
    const report = await runSiasSync({
      period,
      apply: Boolean(apply),
      createCourses: Boolean(createCourses),
      department: department || undefined,
      level: level || undefined,
      client: captureClient(payload),
      actorId: req.user?.id ?? null,
    });
    res.json({ ok: true, report });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/^Invalid SIAS period|^Refusing to apply|^Choose either|^--self/.test(message)) {
      return res.status(400).json({ ok: false, error: message });
    }
    next(err);
  }
});

module.exports = router;
