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
    const result = await courseService.findCoursesAsLookup({
      instructorId: req.user.id,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function createNewCourse(req, res, next) {
  try {
    const result = await courseService.createCourse({ ...req.body }, req.user);

    res.status(result.attached ? 200 : 201).json({
      message: result.attached
        ? "Existing course attached successfully"
        : "Course created successfully",
      resource: result.course,
      attached: result.attached,
      notices: result.notices,
    });
  } catch (err) {
    next(err);
  }
}

async function updateCourse(req, res, next) {
  try {
    const { course, notices, protectedSyllabi } = await courseService.updateCourse({
      courseId: req.params.id,
      data: { ...req.body },
      actor: req.user,
    });
    res.json({
      message: "Course updated successfully",
      resources: course,
      notices,
      protectedSyllabi,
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
    const { programId, instructorIds } = req.body || {};
    // Passed through rather than defaulted to an empty array: a request that
    // lost the field must be refused by the service, not clear every teacher.
    const result = await courseService.assignInstructors({
      courseId,
      programId,
      instructorIds,
      actor: req.user,
    });

    // Fire-and-forget: freshly added instructors learn they can start
    // authoring. The dispatcher never throws into this request.
    notifyCourseAssigned({
      actorUserId: req.user.id,
      recipientUserIds: result.addedInstructorIds,
      courseLabel: `${result.courseCode} (${result.courseTitle})`,
      programName: result.programName,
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
