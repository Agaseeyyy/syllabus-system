const { Router } = require("express");
const { listUsers } = require("./users.controller");
const requireRole = require("../../shared/lib/middlewares/requireRole");
const { ROLES } = require("../../shared/lib/constants/roles");

const router = Router();
router.get("/", requireRole(ROLES.STAFF, ROLES.PC), listUsers);
module.exports = router;