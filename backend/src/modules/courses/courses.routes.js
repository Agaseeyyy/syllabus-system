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

router
  .route("/")
  .get(requireRole(ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), getCourses)
  .post(requireRole(ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), createNewCourse);

router
  .route("/:id")
  .patch(requireRole(ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), updateCourse)
  .delete(requireRole(ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR), deleteCourse);

router
  .post(
    "/:id/assign-instructors",
    requireRole(ROLES.STAFF, ROLES.PC, ROLES.INSTRUCTOR),
    assignInstructors,
  );

module.exports = router;
