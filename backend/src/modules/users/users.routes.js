const { Router } = require("express");
const { listUsers, updateUserRole, updateUserProgram } = require("./users.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();
router.get("/", requireRole(ROLES.ADMIN, ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), listUsers);
router.patch("/:id/role", requireRole(ROLES.ADMIN, ROLES.PC, ROLES.STAFF), updateUserRole);
// Dean staff mirror the admin users table: they may assign a reviewer's
// program, but never on an admin account (guarded in the service).
router.patch("/:id/program", requireRole(ROLES.ADMIN, ROLES.STAFF), updateUserProgram);
module.exports = router;