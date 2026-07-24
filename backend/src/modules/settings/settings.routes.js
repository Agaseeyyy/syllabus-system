const { Router } = require("express");
const settingsController = require("./settings.controller");
const requireRole = require("../../middlewares/requireRole");
const { ROLES } = require("../../constants/roles");

const router = Router();

router
  .route("/")
  .get(requireRole(ROLES.STAFF, ROLES.INSTRUCTOR, ROLES.PC), settingsController.getSettings)
  .patch(requireRole(ROLES.STAFF), settingsController.updateSettings);

module.exports = router;
