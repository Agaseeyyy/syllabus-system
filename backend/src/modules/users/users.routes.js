const { Router } = require("express");
const { listUsers, updateUserRole } = require("./users.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();
router.get("/", requireRole(ROLES.ADMIN, ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), listUsers);
router.patch("/:id/role", requireRole(ROLES.ADMIN, ROLES.PC, ROLES.STAFF), updateUserRole);
module.exports = router;