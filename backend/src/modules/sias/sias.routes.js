"use strict";

const { Router } = require("express");

const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");
const { prisma } = require("../../shared/lib/db");
const { getUserProgramScope } = require("../../shared/lib/program-scope");
const { runSiasSync } = require("./sync.service");
const { captureClient } = require("./capture");
const { SiasClient } = require("./client");

const router = Router();
router.use(requireRole(ROLES.PC));

// Preview or apply a captured SIAS subject-load payload. Program Chairs own
// this import; administrators are intentionally excluded.
router.post("/sync", async (req, res, next) => {
  if (req.user?.role !== ROLES.PC) {
    return res.status(403).json({
      ok: false,
      error: "Only Program Chairs can run the SIAS sync.",
    });
  }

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
    const scope = await getUserProgramScope(req.user);
    if (scope.type !== "programs" || scope.programIds.size !== 1) {
      return res.status(403).json({
        ok: false,
        error:
          "Your account is not assigned to a program. An administrator must set it in Users first.",
      });
    }

    const report = await runSiasSync({
      period,
      apply: Boolean(apply),
      createCourses: Boolean(createCourses),
      programId: [...scope.programIds][0],
      department: department || undefined,
      level: level || undefined,
      client: captureClient(payload),
      actorId: req.user.id,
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

// Live sync from the RPA REST API. There is no department-wide subject-load
// endpoint, so query only the mapped instructors in the PC's program. The
// service account comes from SIAS_API_* and never leaves the server.
router.post("/sync-live", async (req, res, next) => {
  if (req.user?.role !== ROLES.PC) {
    return res.status(403).json({
      ok: false,
      error: "Only Program Chairs can run the SIAS sync.",
    });
  }

  const {
    period,
    apply = false,
    createCourses = false,
    department,
    level,
  } = req.body ?? {};

  if (!period || typeof period !== "string") {
    return res.status(400).json({ ok: false, error: "period is required." });
  }

  try {
    const scope = await getUserProgramScope(req.user);
    if (scope.type !== "programs" || scope.programIds.size !== 1) {
      return res.status(403).json({
        ok: false,
        error:
          "Your account is not assigned to a program. An administrator must set it in Users first.",
      });
    }
    const programId = [...scope.programIds][0];

    const users = await prisma.user.findMany({
      where: { programId, siasInstructorCode: { not: null } },
      select: { siasInstructorCode: true },
    });
    const instructorCodes = [
      ...new Set(
        users
          .map((user) => user.siasInstructorCode?.trim())
          .filter(Boolean),
      ),
    ];
    if (instructorCodes.length === 0) {
      return res.status(400).json({
        ok: false,
        error:
          "No instructor in your program has a SIAS code. An administrator must set the codes in Users.",
      });
    }

    const report = await runSiasSync({
      period,
      apply: Boolean(apply),
      createCourses: Boolean(createCourses),
      programId,
      instructorCodes,
      client: SiasClient.fromEnv(),
      actorId: req.user.id,
      // The instructor itself scopes the response. A department filter can
      // silently hide cross-department loads, so leave it off.
      department: department || null,
      level: level || undefined,
    });
    res.json({ ok: true, report });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/^Invalid SIAS period|^Refusing to apply|^Choose either|^--self/.test(message)) {
      return res.status(400).json({ ok: false, error: message });
    }
    if (/^SIAS is not configured/.test(message)) {
      return res.status(503).json({ ok: false, error: message });
    }
    if (err?.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ ok: false, error: message });
    }
    next(err);
  }
});

module.exports = router;
