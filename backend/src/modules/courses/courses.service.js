const { AppError } = require("../../utils/app-error.utils");
const { prisma } = require("../../config/db");

const COURSE_INCLUDE = {
  classes: { select: { type: true, hours: true } },
  programs: { select: { id: true, name: true } },
  curriculum: {
    select: {
      id: true,
      curriculumId: true,
      courseId: true,
      yearLevel: true,
      semester: true,
      courseDescription: true,
      curriculum: { select: { id: true, name: true } },
      instructors: { select: { id: true, name: true, email: true } },
    },
  },
};

async function findCourses() {
  return prisma.courses.findMany({
    select: {
      id: true,
      courseCode: true,
      title: true,
      units: true,
      prerequisites: true,
      courseDescription: true,
      classes: { select: { type: true, hours: true } },
      programs: { select: { id: true, name: true } },
      curriculum: {
        select: {
          id: true,
          curriculumId: true,
          courseId: true,
          yearLevel: true,
          semester: true,
          courseDescription: true,
          curriculum: { select: { id: true, name: true } },
          instructors: { select: { id: true, name: true, email: true } },
        },
      },
      createdAt: true,
    },
  });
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
      classes: { select: { type: true, hours: true } },
      programs: { select: { id: true, name: true } },
      curriculum: {
        select: {
          id: true,
          curriculumId: true,
          courseId: true,
          yearLevel: true,
          semester: true,
          courseDescription: true,
          curriculum: { select: { id: true, name: true } },
          instructors: { select: { id: true, name: true, email: true } },
        },
      },
    },
    where: {
      OR: [
        { instructors: { some: { id: instructorId } } },
        {
          curriculum: {
            some: { instructors: { some: { id: instructorId } } },
          },
        },
      ],
    },
  });

  const programs = await prisma.program.findMany({
    select: { id: true, name: true },
  });

  return { courses, programs };
}

function normalizeProgramIds(payload) {
  if (Array.isArray(payload.programIds) && payload.programIds.length > 0) {
    return payload.programIds;
  }
  if (payload.programId) {
    return [payload.programId];
  }
  return [];
}

function normalizeCurriculumEntries(entries) {
  if (!entries) return [];
  if (!Array.isArray(entries)) {
    throw new AppError("curriculumEntries must be an array", 400);
  }
  return entries.map((entry, index) => {
    if (!entry.curriculumId) {
      throw new AppError(
        `curriculumEntries[${index}].curriculumId is required`,
        400,
      );
    }
    if (!entry.semester) {
      throw new AppError(
        `curriculumEntries[${index}].semester is required`,
        400,
      );
    }
    const yearLevel = Array.isArray(entry.yearLevel)
      ? entry.yearLevel
      : entry.yearLevel !== undefined && entry.yearLevel !== null
        ? [Number(entry.yearLevel)]
        : [];
    if (yearLevel.length === 0) {
      throw new AppError(
        `curriculumEntries[${index}].yearLevel must include at least one value`,
        400,
      );
    }
    return {
      curriculumId: entry.curriculumId,
      yearLevel: yearLevel.map((n) => Number(n)),
      semester: String(entry.semester),
      courseDescription: entry.courseDescription || null,
    };
  });
}

async function createCourse(payload) {
  const {
    courseCode,
    title,
    units,
    prerequisites,
    courseDescription,
    programIds: rawProgramIds,
    programId,
    curriculumEntries: rawEntries,
    classes,
  } = payload;

  if (!courseCode || !title || units === undefined) {
    throw new AppError("courseCode, title and units are required", 400);
  }

  const programIds = normalizeProgramIds({
    programIds: rawProgramIds,
    programId,
  });
  if (programIds.length === 0) {
    throw new AppError("At least one program is required", 400);
  }

  const curriculumEntries = normalizeCurriculumEntries(rawEntries);

  return prisma.courses.create({
    data: {
      courseCode,
      title,
      units: Number(units),
      prerequisites: prerequisites || null,
      courseDescription: courseDescription || null,
      programs: { connect: programIds.map((id) => ({ id })) },
      ...(Array.isArray(classes) && classes.length > 0
        ? {
            classes: {
              createMany: {
                data: classes.map((c) => ({ type: c.type, hours: Number(c.hours) })),
              },
            },
          }
        : {}),
      ...(curriculumEntries.length > 0
        ? {
            curriculum: {
              createMany: {
                data: curriculumEntries,
              },
            },
          }
        : {}),
    },
    include: COURSE_INCLUDE,
  });
}

async function updateCourse({ courseId, data }) {
  const existing = await prisma.courses.findUnique({ where: { id: courseId } });
  if (!existing) {
    throw new AppError("Course not found", 404);
  }

  const {
    courseCode,
    title,
    units,
    prerequisites,
    courseDescription,
    programIds: rawProgramIds,
    programId,
    curriculumEntries: rawEntries,
    classes,
  } = data;

  const updatedPayload = {};

  for (const key of [
    "courseCode",
    "title",
    "units",
    "prerequisites",
    "courseDescription",
  ]) {
    if (data[key] !== undefined) {
      updatedPayload[key] =
        key === "units" ? Number(data[key]) : data[key];
    }
  }

  if (rawProgramIds !== undefined || programId !== undefined) {
    const programIds = normalizeProgramIds({
      programIds: rawProgramIds,
      programId,
    });
    if (programIds.length === 0) {
      throw new AppError("At least one program is required", 400);
    }
    updatedPayload.programs = {
      set: programIds.map((id) => ({ id })),
    };
  }

  if (Array.isArray(classes)) {
    if (classes.length === 0) {
      throw new AppError("At least one class component is required", 400);
    }
    updatedPayload.classes = {
      deleteMany: {},
      create: classes.map((c) => ({ type: c.type, hours: Number(c.hours) })),
    };
  }

  if (rawEntries !== undefined) {
    const curriculumEntries = normalizeCurriculumEntries(rawEntries);
    updatedPayload.curriculum = {
      deleteMany: {},
      ...(curriculumEntries.length > 0
        ? { createMany: { data: curriculumEntries } }
        : {}),
    };
  }

  return prisma.courses.update({
    where: { id: courseId },
    data: updatedPayload,
    include: COURSE_INCLUDE,
  });
}

async function deleteCourse({ courseId }) {
  const existing = await prisma.courses.findUnique({ where: { id: courseId } });
  if (!existing) {
    throw new AppError("Course not found", 404);
  }
  return prisma.courses.delete({ where: { id: courseId } });
}

function getCurrentAcademicYear() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-indexed; academic year starts in June
  return month >= 5 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

async function assignInstructors({ courseId, curriculumId, instructorIds }) {
  if (!curriculumId) {
    throw new AppError("curriculumId is required", 400);
  }
  if (!Array.isArray(instructorIds)) {
    throw new AppError("instructorIds must be an array", 400);
  }

  const join = await prisma.curriculumCourse.findUnique({
    where: {
      curriculumId_courseId: { curriculumId, courseId },
    },
  });

  if (!join) {
    throw new AppError(
      "This course is not part of the specified curriculum",
      404,
    );
  }

  const updatedJoin = await prisma.curriculumCourse.update({
    where: { id: join.id },
    data: {
      instructors: {
        set: instructorIds.map((id) => ({ id })),
      },
    },
    include: {
      instructors: { select: { id: true, name: true, email: true } },
      curriculum: { select: { id: true, name: true } },
    },
  });

  const academicYear = getCurrentAcademicYear();
  const syllabus = await prisma.syllabus.findUnique({
    where: {
      courseId_curriculumId_academicYear: {
        courseId,
        curriculumId,
        academicYear,
      },
    },
  });

  if (syllabus) {
    await prisma.syllabus.update({
      where: { id: syllabus.id },
      data: {
        instructors: {
          set: instructorIds.map((id) => ({ id })),
        },
      },
    });
  }

  return updatedJoin;
}

module.exports = {
  findCourses,
  findCoursesAsLookup,
  createCourse,
  updateCourse,
  deleteCourse,
  assignInstructors,
};
