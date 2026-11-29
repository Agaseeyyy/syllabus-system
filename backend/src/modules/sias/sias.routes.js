"use strict";

const { Router } = require("express");

const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");
const { SiasClient } = require("./client");
const { runRpaSync, getRpaSyncStatus } = require("./rpa-sync.service");

const router = Router();
router.use(requireRole(ROLES.PC));

// RPA sync status for the Courses-page card. Program Chairs and administrators
// both own the catalog; instructors are blocked by the router's role guard.
router.get("/status", async (_req, res, next) => {
  try {
    res.json(await getRpaSyncStatus());
  } catch (err) {
    next(err);
  }
});

// Run the all-CCS RPA sync now. A per-run overwrite is admin-only because one
// chair would otherwise overwrite curated courses in every CCS program.
router.post("/sync-now", async (req, res, next) => {
  const { overwriteManualCourses = false, period } = req.body ?? {};

  if (overwriteManualCourses && req.user?.role !== ROLES.ADMIN) {
    return res.status(403).json({
      ok: false,
      error: "Only administrators can overwrite manual course edits.",
    });
  }

  try {
    const report = await runRpaSync({
      period: typeof period === "string" && period.trim() ? period.trim() : null,
      overwriteManualCourses: Boolean(overwriteManualCourses),
      actorId: req.user?.id ?? null,
      client: SiasClient.fromEnv(),
    });
    res.json({ ok: true, report });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/^Invalid SIAS period|^The active term|^No SIAS faculty found|^Refusing/.test(message)) {
      return res.status(400).json({ ok: false, error: message });
    }
    if (/^SIAS is not configured|^Could not read the active period|^SIAS did not return a valid period/.test(message)) {
      return res.status(503).json({ ok: false, error: message });
    }
    if (err?.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ ok: false, error: message });
    }
    next(err);
  }
});

module.exports = router;
