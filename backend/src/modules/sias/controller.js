"use strict";

const { ROLES } = require("../../shared/constants/roles");
const {
  runRpaSync,
  previewRpaSync,
  applyRpaSyncPreview,
} = require("./sync/service");
const { getRpaSyncStatus } = require("./sync/status");

function handleSyncError(err, res, next) {
  const message = err instanceof Error ? err.message : String(err);
  if (err?.status === 403) {
    return res.status(403).json({ ok: false, error: message });
  }
  if (err?.status === 410) {
    return res.status(410).json({ ok: false, error: message });
  }
  if (message === "A SIAS sync is already running.") {
    return res.status(409).json({ ok: false, error: message });
  }
  if (
    /^The SIAS faculty cache is empty\.|^Invalid SIAS period|^The active term|^No SIAS faculty found|^Refusing/.test(
      message,
    )
  ) {
    return res.status(400).json({ ok: false, error: message });
  }
  if (
    /^SIAS is not configured|^Could not read the active period|^SIAS did not return a valid period/.test(
      message,
    )
  ) {
    return res.status(503).json({ ok: false, error: message });
  }
  if (err?.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ ok: false, error: message });
  }
  return next(err);
}

function parseSyncOptions(req, res) {
  const { overwriteManualCourses = false, period } = req.body ?? {};

  if (overwriteManualCourses && req.user?.role !== ROLES.ADMIN) {
    res.status(403).json({
      ok: false,
      error: "Only administrators can overwrite manual course edits.",
    });
    return null;
  }

  return {
    period: typeof period === "string" && period.trim() ? period.trim() : null,
    overwriteManualCourses: Boolean(overwriteManualCourses),
    actorId: req.user?.id ?? null,
  };
}

async function getStatus(_req, res, next) {
  try {
    res.json(await getRpaSyncStatus());
  } catch (err) {
    next(err);
  }
}

async function previewSync(req, res, next) {
  const options = parseSyncOptions(req, res);
  if (!options) return;

  try {
    const preview = await previewRpaSync(options);
    res.json({ ok: true, preview });
  } catch (err) {
    handleSyncError(err, res, next);
  }
}

async function applySync(req, res, next) {
  const { token } = req.body ?? {};
  if (typeof token !== "string" || !token.trim()) {
    return res.status(400).json({
      ok: false,
      error: "A sync preview token is required.",
    });
  }

  try {
    const report = await applyRpaSyncPreview({
      token: token.trim(),
      actorId: req.user?.id ?? null,
    });
    res.json({ ok: true, report });
  } catch (err) {
    handleSyncError(err, res, next);
  }
}

async function runSyncNow(req, res, next) {
  const options = parseSyncOptions(req, res);
  if (!options) return;

  try {
    const report = await runRpaSync(options);
    res.json({ ok: true, report });
  } catch (err) {
    handleSyncError(err, res, next);
  }
}

module.exports = { getStatus, previewSync, applySync, runSyncNow };
