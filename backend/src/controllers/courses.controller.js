const courseService = require("../service/courses.service");

async function getCourses(req, res) {
  const courses = await courseService.findCourses();
  res.json(courses);
}

async function getCoursesByInstructor(req, res) {
  const instructorId = req.user.id;

  const courses = await courseService.findCoursesAsLookup({ instructorId });
  res.json(courses);
}

async function createNewCourse(req, res, next) {
  const instructorId = req.user.id;

  try {
    const course = await courseService.createCourse({
      ...req.body,
      instructorId,
    });
    res.json(course);
  } catch (error) {
    next(error);
  }
}

async function updateCourse(req, res, next) {
  const courseId = req.params.id;
  const instructorId = req.user.id;

  try {
    const updatedCourse = await courseService.updateCourse({
      courseId,
      instructorId,
      data: req.body,
    });
    res.json({
      message: "Course updated successfully",
      resources: updatedCourse,
    });
  } catch (error) {
    next(error);
  }
}

async function deleteCourse(req, res, next) {
  const courseId = req.params.id;
  const instructorId = req.user.id;

  try {
    const deletedCourse = await courseService.deleteCourse({
      courseId,
      instructorId,
    });
    res.json({
      message: "Course deleted successfully",
      resources: deletedCourse,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getCourses,
  getCoursesByInstructor,
  createNewCourse,
  updateCourse,
  deleteCourse,
};
