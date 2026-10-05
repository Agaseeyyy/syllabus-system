const courseService = require("./courses.service");
const {
  notifyCourseAssigned,
  notifyApprovalPending,
  notifyApprovalDecided,
} = require("../notifications");
const { ROLES } = require("../../shared/constants/roles");
const { prisma } = require("../../shared/lib/db");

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
    const result = await courseService.findCoursesAsLookup({ instructorId });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

async function createNewCourse(req, res, next) {
  try {
    let payload = { ...req.body };

    // When an INSTRUCTOR creates a course, ensure self-assignment + preserve co-instructors
    if (req.user && req.user.role === ROLES.INSTRUCTOR) {
      if (Array.isArray(payload.curriculumEntries) && payload.curriculumEntries.length > 0) {
        payload.curriculumEntries = payload.curriculumEntries.map((entry) => {
          const ids = new Set(Array.isArray(entry.instructorIds) ? entry.instructorIds : []);
          ids.add(req.user.id);
          return {
            ...entry,
            instructorIds: Array.from(ids),
          };
        });
      } else {
        const defaultCurriculum = await prisma.curriculum.findFirst();
        if (defaultCurriculum) {
          payload.curriculumEntries = [
            {
              curriculumId: defaultCurriculum.id,
              yearLevel: [1],
              semester: "1st Semester",
              courseDescription: req.body.courseDescription || null,
              prerequisites: req.body.prerequisites || null,
              corequisites: req.body.corequisites || null,
              instructorIds: [req.user.id],
            },
          ];
        }
      }
    }

    const course = await courseService.createCourse(payload, req.user);

    // Fire-and-forget: an instructor's course awaits a chair's review, so the
    // program's PCs learn about it. The dispatcher never throws here.
    if (course.status === "PENDING") {
      notifyApprovalPending({
        kind: "course",
        actorUserId: req.user.id,
        entityLabel: `${course.courseCode} (${course.title})`,
        curriculumId: payload.curriculumEntries?.[0]?.curriculumId,
        entityId: course.id,
      });
    }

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

async function approveCourse(req, res, next) {
  try {
    const result = await courseService.approveCourse({
      courseId: req.params.id,
    });

    // Only the request that actually flipped the row notifies the creator, so
    // two chairs approving at once cannot deliver the news twice.
    if (result.approved) {
      notifyApprovalDecided({
        kind: "course",
        actorUserId: req.user.id,
        creatorUserId: result.course.createdById,
        entityLabel: `${result.course.courseCode} (${result.course.title})`,
        entityId: result.course.id,
      });
    }

    res.json({
      message: "Course approved successfully",
      resource: result.course,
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
  approveCourse,
  assignInstructors,
};
