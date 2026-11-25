const { Router } = require("express");
const {
  listUsers,
  updateUserRole,
  updateUserProgram,
  updateUserSiasCode,
} = require("./users.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();
router.get("/", requireRole(ROLES.ADMIN, ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), listUsers);
router.patch("/:id/role", requireRole(ROLES.ADMIN, ROLES.PC, ROLES.STAFF), updateUserRole);
// Program scope belongs to Program Chairs only and is assigned in the admin
// users table.
router.patch("/:id/program", requireRole(ROLES.ADMIN), updateUserProgram);
// The SIAS code is an external identity, so only an administrator may set it.
router.patch("/:id/sias-code", requireRole(ROLES.ADMIN), updateUserSiasCode);
module.exports = router;