const courseService = require("./courses.service");
const { ROLES } = require("../../shared/lib/constants/roles");
const { prisma } = require("../../shared/lib/db");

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
    let payload = { ...req.body };
    
    // Automatically link to default curriculum and assign the instructor if they are an INSTRUCTOR
    if (req.user && req.user.role === ROLES.INSTRUCTOR) {
      const defaultCurriculum = await prisma.curriculum.findFirst();
      if (defaultCurriculum) {
        payload.curriculumEntries = [{
          curriculumId: defaultCurriculum.id,
          yearLevel: [1],
          semester: "1st Semester",
          courseDescription: req.body.courseDescription || null,
          prerequisites: req.body.prerequisites || null
        }];
      }
    }

    const course = await courseService.createCourse(payload);

    if (req.user && req.user.role === ROLES.INSTRUCTOR && payload.curriculumEntries) {
      await courseService.assignInstructors({
        courseId: course.id,
        curriculumId: payload.curriculumEntries[0].curriculumId,
        instructorIds: [req.user.id]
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
    let data = { ...req.body };

    if (req.user && req.user.role === ROLES.INSTRUCTOR) {
      const existingRelation = await prisma.curriculumCourse.findFirst({
        where: {
          courseId: req.params.id,
          instructors: { some: { id: req.user.id } }
        }
      });

      if (existingRelation) {
        data.curriculumEntries = [{
          curriculumId: existingRelation.curriculumId,
          yearLevel: existingRelation.yearLevel,
          semester: existingRelation.semester,
          courseDescription: req.body.courseDescription !== undefined ? req.body.courseDescription : existingRelation.courseDescription,
          prerequisites: req.body.prerequisites !== undefined ? req.body.prerequisites : existingRelation.prerequisites
        }];
      }
    }

    const updated = await courseService.updateCourse({
      courseId: req.params.id,
      data,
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
