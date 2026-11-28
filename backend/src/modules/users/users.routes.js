const { Router } = require("express");
const {
  listUsers,
  getMyProfile,
  updateMyProfile,
  updateUserRole,
  updateUserProgram,
  updateUserSiasCode,
} = require("./users.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();
const AUTHENTICATED_ROLES = [
  ROLES.ADMIN,
  ROLES.STAFF,
  ROLES.PC,
  ROLES.INSTRUCTOR,
];

router.get("/", requireRole(...AUTHENTICATED_ROLES), listUsers);
// The signed-in user's own signatory identity. Keep these literal paths above
// the /:id routes so "me" is never parsed as a user id.
router.get("/me", requireRole(...AUTHENTICATED_ROLES), getMyProfile);
router.put("/me/profile", requireRole(...AUTHENTICATED_ROLES), updateMyProfile);
router.patch("/:id/role", requireRole(ROLES.ADMIN, ROLES.PC, ROLES.STAFF), updateUserRole);
// Program scope belongs to Program Chairs only and is assigned in the admin
// users table.
router.patch("/:id/program", requireRole(ROLES.ADMIN), updateUserProgram);
// The SIAS code is an external identity, so only an administrator may set it.
router.patch("/:id/sias-code", requireRole(ROLES.ADMIN), updateUserSiasCode);
module.exports = router;