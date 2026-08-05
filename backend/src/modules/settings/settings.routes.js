const { Router } = require("express");
const settingsController = require("./settings.controller");
const requireRole = require("../../shared/lib/middlewares/requireRole");
const { ROLES } = require("../../shared/lib/constants/roles");

const router = Router();

router
  .route("/")
  .get(requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC), settingsController.getSettings)
  .patch(requireRole(ROLES.STAFF), settingsController.updateSettings);

module.exports = router;
