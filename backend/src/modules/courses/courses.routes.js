const { Router } = require("express");
const {
  getCourses,
  getCoursesByInstructor,
  createNewCourse,
  updateCourse,
  deleteCourse,
  assignInstructors,
} = require("./courses.controller");
const requireRole = require("../../shared/middlewares/requireRole");
const { ROLES } = require("../../shared/constants/roles");

const router = Router();

router.get("/instructor", getCoursesByInstructor);

// Dean's office (STAFF) holds document control, not the academic roster, so it
// is absent from these grants. ADMIN bypasses requireRole.
router
  .route("/")
  .get(requireRole(ROLES.PC, ROLES.INSTRUCTOR), getCourses)
  .post(requireRole(ROLES.PC, ROLES.INSTRUCTOR), createNewCourse);

router
  .route("/:id")
  .patch(requireRole(ROLES.PC, ROLES.INSTRUCTOR), updateCourse)
  .delete(requireRole(ROLES.PC, ROLES.INSTRUCTOR), deleteCourse);

router
  .post(
    "/:id/assign-instructors",
    requireRole(ROLES.PC, ROLES.INSTRUCTOR),
    assignInstructors,
  );

module.exports = router;
