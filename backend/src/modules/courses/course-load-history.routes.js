const { Router } = require("express");
const { listCourseLoadHistory } = require("./course-load-history.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();

// A chair reads their own program's history; admin and dean staff read all.
// The service applies the program scope, so the route does not need an id.
router
  .route("/")
  .get(requireRole(ROLES.PC, ROLES.STAFF), listCourseLoadHistory);

module.exports = router;
