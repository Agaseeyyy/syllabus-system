const courseService = require("./courses.service");
const { notifyCourseAssigned } = require("../notifications");

async function getCourses(req, res, next) {
  try {
    const result = await courseService.findCourses({
      actor: req.user,
      query: req.query,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function getCourseOptions(req, res, next) {
  try {
    const courses = await courseService.findCourseOptions({ actor: req.user });
    res.json({ courses });
  } catch (err) {
    next(err);
  }
}

async function getCoursesByInstructor(req, res, next) {
  try {
    const instructorId = req.user.id;
    // Lazy require keeps the courses -> settings -> syllabus -> settings load
    // order acyclic.
    const settings = await require("../settings").getSettings();
    const result = await courseService.findCoursesAsLookup({
      instructorId,
      academicYear: settings.academicYear,
      semester: settings.semester,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function createNewCourse(req, res, next) {
  try {
    const course = await courseService.createCourse({ ...req.body }, req.user);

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
    const { course, notices } = await courseService.updateCourse({
      courseId: req.params.id,
      data: { ...req.body },
      actor: req.user,
    });
    res.json({
      message: "Course updated successfully",
      resources: course,
      notices,
    });
  } catch (err) {
    next(err);
  }
}

async function deleteCourse(req, res, next) {
  try {
    const deleted = await courseService.deleteCourse({
      courseId: req.params.id,
      actor: req.user,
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
    // Passed through rather than defaulted to an empty array: a request that
    // lost the field must be refused by the service, not clear every teacher.
    const result = await courseService.assignInstructors({
      courseId,
      curriculumId,
      instructorIds,
      actor: req.user,
    });

    // Fire-and-forget: freshly added instructors learn they can start
    // authoring. The dispatcher never throws into this request.
    notifyCourseAssigned({
      actorUserId: req.user.id,
      recipientUserIds: result.addedInstructorIds,
      courseLabel: `${result.courseCode} (${result.courseTitle})`,
      curriculumName: result.curriculumName,
      semester: result.semester,
    });

    res.json({
      message: "Instructors assigned successfully",
      resource: result.placement,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getCourses,
  getCourseOptions,
  getCoursesByInstructor,
  createNewCourse,
  updateCourse,
  deleteCourse,
  assignInstructors,
};
