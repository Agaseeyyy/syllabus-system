const { Router } = require("express");
const {
  getCourses,
  getCourseOptions,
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

// A literal path, so it is registered above the /:id block below; declared
// after it, "options" would be captured as an id.
router
  .route("/options")
  .get(requireRole(ROLES.PC, ROLES.INSTRUCTOR), getCourseOptions);

// Dean's office (STAFF) holds document control, not the academic roster, so it
// is absent from these grants. ADMIN bypasses requireRole. Instructors read the
// catalog only; the chair (and admin) controls course and roster writes.
router
  .route("/")
  .get(requireRole(ROLES.PC, ROLES.INSTRUCTOR), getCourses)
  .post(requireRole(ROLES.PC), createNewCourse);

router
  .route("/:id")
  .patch(requireRole(ROLES.PC), updateCourse)
  .delete(requireRole(ROLES.PC), deleteCourse);

router
  .post(
    "/:id/assign-instructors",
    requireRole(ROLES.PC),
    assignInstructors,
  );

module.exports = router;
