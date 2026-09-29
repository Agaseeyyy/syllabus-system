const { Router } = require("express");
const { listUsers, updateUserRole, updateUserProgram } = require("./users.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();
router.get("/", requireRole(ROLES.ADMIN, ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), listUsers);
router.patch("/:id/role", requireRole(ROLES.ADMIN, ROLES.PC, ROLES.STAFF), updateUserRole);
// Program scope belongs to Program Chairs only and is assigned in the admin
// users table.
router.patch("/:id/program", requireRole(ROLES.ADMIN), updateUserProgram);
module.exports = router;