const courseService = require("./courses.service");

async function getCourses(req, res, next) {
  try {
    const courses = await courseService.findCourses();
    res.json(courses);
  } catch (err) {
    next(err);
  }
}

async function getCoursesByInstructor(req, res, next) {
  try {
    const instructorId = req.user.id;
    const result = await courseService.findCoursesAsLookup({ instructorId });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function createNewCourse(req, res, next) {
  try {
    const course = await courseService.createCourse(req.body);
    res.status(201).json({
      message: "Course created successfully",
      resource: course,
    });
  } catch (err) {
    next(err);
  }
}

async function updateCourse(req, res, next) {
  try {
    const updated = await courseService.updateCourse({
      courseId: req.params.id,
      data: req.body,
    });
    res.json({
      message: "Course updated successfully",
      resources: updated,
    });
  } catch (err) {
    next(err);
  }
}

async function deleteCourse(req, res, next) {
  try {
    const deleted = await courseService.deleteCourse({
      courseId: req.params.id,
    });
    res.json({
      message: "Course deleted successfully",
      resources: deleted,
    });
  } catch (err) {
    next(err);
  }
}

async function assignInstructors(req, res, next) {
  try {
    const courseId = req.params.id;
    const { curriculumId, instructorIds } = req.body || {};
    const result = await courseService.assignInstructors({
      courseId,
      curriculumId,
      instructorIds: Array.isArray(instructorIds) ? instructorIds : [],
    });
    res.json({
      message: "Instructors assigned successfully",
      resource: result,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getCourses,
  getCoursesByInstructor,
  createNewCourse,
  updateCourse,
  deleteCourse,
  assignInstructors,
};
