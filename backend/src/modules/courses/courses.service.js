const { AppError } = require("../../utils/app-error.utils");
const { prisma } = require("../../config/db");

async function findCourses() {
  const courses = await prisma.courses.findMany({
    select: {
      id: true,
      courseCode: true,
      title: true,
      units: true,
      prerequisites: true,
      courseDescription: true,
      classes: {
        select: {
          type: true,
          hours: true,
        },
      },
      programs: {
        select: {
          id: true,
          name: true,
        },
      },
      createdAt: true,
    },
  });
  return courses;
}

async function findCoursesAsLookup({ instructorId }) {
  const courses = await prisma.courses.findMany({
    select: {
      id: true,
      courseCode: true,
      title: true,
      units: true,
      prerequisites: true,
      courseDescription: true,
      classes: {
        select: {
          type: true,
          hours: true,
        },
      },
      programs: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    where: {
      instructors: {
        some: {
          id: instructorId,
        },
      },
    },
  });

  const programs = await prisma.program.findMany({
    select: {
      id: true,
      name: true,
    },
  });

  return { courses, programs };
}

async function createCourse({
  courseCode,
  title,
  units,
  prerequisites,
  courseDescription,
  instructorId,
  programId,
  classes,
}) {
  const course = await prisma.courses.create({
    data: {
      courseCode,
      title,
      units,
      prerequisites: prerequisites,
      courseDescription: courseDescription,
      instructors: {
        connect: {
          id: instructorId,
        },
      },
      programs: {
        connect: [
          {
            id: programId,
          },
        ],
      },
      classes: {
        createMany: {
          data: classes.map((classData) => ({
            ...classData,
          })),
        },
      },
    },
  });

  return course;
}

async function updateCourse({ courseId, instructorId, data }) {
  if (!(await doesCourseExists({ courseId, instructorId }))) {
    throw new AppError("Course not found or not authorized", 404);
  }

  const { programIds, classes, ...rest } = data;

  const updatedPayload = {};

  for (const key of [
    "courseCode",
    "title",
    "units",
    "prerequisites",
    "courseDescription",
  ]) {
    if (rest[key] !== undefined) {
      updatedPayload[key] = rest[key];
    }
  }

  if (programIds !== undefined) {
    if (!Array.isArray(programIds) || programIds.length === 0) {
      throw new AppError("At least one program is required", 400);
    }
    updatedPayload.programs = {
      set: programIds.map((id) => ({ id })),
    };
  }

  if (classes !== undefined) {
    if (!Array.isArray(classes) || classes.length === 0) {
      throw new AppError("At least one class component is required", 400);
    }
    updatedPayload.classes = {
      deleteMany: {},
      create: classes.map((classData) => ({
        type: classData.type,
        hours: classData.hours,
      })),
    };
  }

  const course = await prisma.courses.update({
    where: {
      id: courseId,
      instructors: {
        some: {
          id: instructorId,
        },
      },
    },
    data: updatedPayload,
    include: {
      programs: true,
    },
  });

  return course;
}

async function deleteCourse({ courseId, instructorId }) {
  if (!(await doesCourseExists({ courseId, instructorId }))) {
    throw new AppError("Course not found or not authorized", 404);
  }

  const deletedCourse = await prisma.courses.delete({
    where: {
      id: courseId,
      instructors: {
        some: {
          id: instructorId,
        },
      },
    },
  });

  return deletedCourse;
}

// helper
async function doesCourseExists({ courseId, instructorId }) {
  const course = await prisma.courses.findUnique({
    where: {
      id: courseId,
      instructors: {
        some: {
          id: instructorId,
        },
      },
    },
  });

  if (!course) {
    return false;
  }
  return true;
}

module.exports = {
  findCourses,
  findCoursesAsLookup,
  createCourse,
  updateCourse,
  deleteCourse,
};
