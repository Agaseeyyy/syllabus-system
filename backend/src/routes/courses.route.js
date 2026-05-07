const { Router } = require("express");
const {
  getCourses,
  getCoursesByInstructor,
  createNewCourse,
  updateCourse,
  deleteCourse,
} = require("../controllers/courses.controller");

const router = Router();

router.get("/instructor", getCoursesByInstructor);
router.route("/").get(getCourses).post(createNewCourse);
router.route("/:id").patch(updateCourse).delete(deleteCourse);

module.exports = router;
