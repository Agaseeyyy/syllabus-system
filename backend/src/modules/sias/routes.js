"use strict";

const { Router } = require("express");

const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");
const { getStatus, previewSync, applySync, runSyncNow } = require("./controller");

const router = Router();
router.use(requireRole(ROLES.PC));

router.get("/status", getStatus);
router.post("/sync-preview", previewSync);
router.post("/sync-apply", applySync);
router.post("/sync-now", runSyncNow);

module.exports = router;
