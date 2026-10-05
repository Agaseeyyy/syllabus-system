const { Router } = require("express");
const {
  getCourses,
  getCourseOptions,
  getCoursesByInstructor,
  createNewCourse,
  updateCourse,
  deleteCourse,
  approveCourse,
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
// is absent from these grants. ADMIN bypasses requireRole.
router
  .route("/")
  .get(requireRole(ROLES.PC, ROLES.INSTRUCTOR), getCourses)
  .post(requireRole(ROLES.PC, ROLES.INSTRUCTOR), createNewCourse);

router
  .route("/:id")
  .patch(requireRole(ROLES.PC, ROLES.INSTRUCTOR), updateCourse)
  .delete(requireRole(ROLES.PC, ROLES.INSTRUCTOR), deleteCourse);

// Approval is the chair's decision alone; ADMIN bypasses requireRole.
router.post("/:id/approve", requireRole(ROLES.PC), approveCourse);

router
  .post(
    "/:id/assign-instructors",
    requireRole(ROLES.PC, ROLES.INSTRUCTOR),
    assignInstructors,
  );

module.exports = router;
