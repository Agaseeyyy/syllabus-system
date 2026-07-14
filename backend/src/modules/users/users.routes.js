const { Router } = require("express");
const { listUsers } = require("./users.controller");
const requireRole = require("../../middlewares/requireRole");
const { ROLES } = require("../../constants/roles");

const router = Router();
router.get("/", requireRole(ROLES.STAFF, ROLES.PC), listUsers);
module.exports = router;