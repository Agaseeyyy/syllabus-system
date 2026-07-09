const { AppError } = require("../../utils/app-error.utils");
const courseService = require("./courses.service");

function normalizeYearLevels(levels) {
  if (!levels) return [];
  if (Array.isArray(levels)) return levels.map((n) => Number(n));
  return [Number(levels)];
}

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
    const payload = { ...req.body };
    if (payload.curriculumEntries) {
      payload.curriculumEntries = payload.curriculumEntries.map((e) => ({
        ...e,
        yearLevel: normalizeYearLevels(e.yearLevel),
      }));
    }
    const course = await courseService.createCourse(payload);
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
    const courseId = req.params.id;
    const payload = { ...req.body };
    if (payload.curriculumEntries) {
      payload.curriculumEntries = payload.curriculumEntries.map((e) => ({
        ...e,
        yearLevel: normalizeYearLevels(e.yearLevel),
      }));
    }
    const updated = await courseService.updateCourse({
      courseId,
      data: payload,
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
