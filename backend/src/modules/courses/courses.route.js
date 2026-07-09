const { Router } = require("express");
const {
  getCourses,
  getCoursesByInstructor,
  createNewCourse,
  updateCourse,
  deleteCourse,
} = require("./courses.controller");
const requireRole = require("../../middlewares/requireRole");
const { ROLES } = require("../../constants/roles");

const router = Router();

// Instructor-specific listing
router.get("/instructor", getCoursesByInstructor);

// General listing — open to all
router
  .route("/")
  .get(requireRole(ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), getCourses)
  .post(requireRole(ROLES.STAFF, ROLES.PC), createNewCourse);

// Single course operations
router
  .route("/:id")
  .patch(requireRole(ROLES.STAFF, ROLES.PC), updateCourse)
  .delete(requireRole(ROLES.STAFF, ROLES.PC), deleteCourse);

module.exports = router;
