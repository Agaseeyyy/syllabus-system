const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");

const COURSE_INCLUDE = {
  classes: { select: { type: true, hours: true } },
  curriculum: {
    select: {
      id: true,
      curriculumId: true,
      courseId: true,
      yearLevel: true,
      semester: true,
      courseDescription: true,
      prerequisites: true,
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
      classes: { select: { type: true, hours: true } },
      curriculum: {
        select: {
          id: true,
          curriculumId: true,
          courseId: true,
          yearLevel: true,
          semester: true,
          courseDescription: true,
          prerequisites: true,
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
      classes: { select: { type: true, hours: true } },
      curriculum: {
        select: {
          id: true,
          curriculumId: true,
          courseId: true,
          yearLevel: true,
          semester: true,
          courseDescription: true,
          prerequisites: true,
          curriculum: { select: { id: true, name: true } },
          instructors: { select: { id: true, name: true, email: true } },
        },
      },
    },
    where: {
      curriculum: {
        some: { instructors: { some: { id: instructorId } } },
      },
    },
  });

  return { courses };
}

function normalizeCurriculumEntries(entries) {
  if (!entries) return [];
  if (!Array.isArray(entries)) {
    throw new AppError("curriculumEntries must be an array.", 400);
  }
  return entries.map((entry, index) => {
    if (!entry.curriculumId) {
      throw new AppError(
        `curriculumEntries[${index}].curriculumId is required.`,
        400,
      );
    }
    if (!entry.semester) {
      throw new AppError(
        `curriculumEntries[${index}].semester is required.`,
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
        `curriculumEntries[${index}].yearLevel must include at least one value.`,
        400,
      );
    }
    return {
      curriculumId: entry.curriculumId,
      yearLevel: yearLevel.map((n) => Number(n)),
      semester: String(entry.semester),
      courseDescription: entry.courseDescription || null,
      prerequisites: entry.prerequisites || null,
      instructorIds: Array.isArray(entry.instructorIds)
        ? entry.instructorIds
        : Array.isArray(entry.instructors)
          ? entry.instructors.map((i) => (typeof i === "string" ? i : i.id)).filter(Boolean)
          : [],
    };
  });
}

async function createCourse(payload) {
  const {
    courseCode,
    title,
    units,
    curriculumEntries: rawEntries,
    classes,
  } = payload;

  if (!courseCode || !title || units === undefined) {
    throw new AppError("courseCode, title, and units are required.", 400);
  }

  const trimmedCode = courseCode.trim();
  const trimmedTitle = title.trim();

  // Allow duplicate course code alone, but NOT the same code AND title combination
  const duplicate = await prisma.courses.findFirst({
    where: {
      courseCode: { equals: trimmedCode, mode: "insensitive" },
      title: { equals: trimmedTitle, mode: "insensitive" },
    },
  });

  if (duplicate) {
    throw new AppError(
      `A course with code "${trimmedCode}" and title "${trimmedTitle}" already exists.`,
      409,
    );
  }

  const curriculumEntries = normalizeCurriculumEntries(rawEntries);

  const course = await prisma.courses.create({
    data: {
      courseCode: trimmedCode,
      title: trimmedTitle,
      units: Number(units),
      ...(Array.isArray(classes) && classes.length > 0
        ? {
            classes: {
              createMany: {
                data: classes.map((c) => ({ type: c.type, hours: Number(c.hours) })),
              },
            },
          }
        : {}),
    },
  });

  for (const entry of curriculumEntries) {
    await prisma.curriculumCourse.create({
      data: {
        courseId: course.id,
        curriculumId: entry.curriculumId,
        yearLevel: entry.yearLevel,
        semester: entry.semester,
        courseDescription: entry.courseDescription,
        prerequisites: entry.prerequisites,
        ...(entry.instructorIds.length > 0
          ? {
              instructors: {
                connect: entry.instructorIds.map((id) => ({ id })),
              },
            }
          : {}),
      },
    });
  }

  return prisma.courses.findUnique({
    where: { id: course.id },
    include: COURSE_INCLUDE,
  });
}

async function updateCourse({ courseId, data }) {
  const existing = await prisma.courses.findUnique({ where: { id: courseId } });
  if (!existing) {
    throw new AppError("Course not found", 404);
  }

  const {
    curriculumEntries: rawEntries,
    classes,
  } = data;

  if (data.courseCode !== undefined || data.title !== undefined) {
    const checkCode = (data.courseCode !== undefined ? data.courseCode : existing.courseCode).trim();
    const checkTitle = (data.title !== undefined ? data.title : existing.title).trim();

    const duplicate = await prisma.courses.findFirst({
      where: {
        id: { not: courseId },
        courseCode: { equals: checkCode, mode: "insensitive" },
        title: { equals: checkTitle, mode: "insensitive" },
      },
    });

    if (duplicate) {
      throw new AppError(
        `A course with code "${checkCode}" and title "${checkTitle}" already exists.`,
        409,
      );
    }
  }

  const updatedPayload = {};

  for (const key of ["courseCode", "title", "units"]) {
    if (data[key] !== undefined) {
      updatedPayload[key] = key === "units" ? Number(data[key]) : data[key];
    }
  }

  if (Array.isArray(classes)) {
    if (classes.length === 0) {
      throw new AppError("At least one class component is required.", 400);
    }
    updatedPayload.classes = {
      deleteMany: {},
      create: classes.map((c) => ({ type: c.type, hours: Number(c.hours) })),
    };
  }

  if (rawEntries !== undefined) {
    const curriculumEntries = normalizeCurriculumEntries(rawEntries);
    await prisma.curriculumCourse.deleteMany({ where: { courseId } });
    for (const entry of curriculumEntries) {
      await prisma.curriculumCourse.create({
        data: {
          courseId,
          curriculumId: entry.curriculumId,
          yearLevel: entry.yearLevel,
          semester: entry.semester,
          courseDescription: entry.courseDescription,
          prerequisites: entry.prerequisites,
          ...(entry.instructorIds.length > 0
            ? {
                instructors: {
                  connect: entry.instructorIds.map((id) => ({ id })),
                },
              }
            : {}),
        },
      });
    }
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
    throw new AppError("Course not found.", 404);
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
    throw new AppError("curriculumId is required.", 400);
  }
  if (!Array.isArray(instructorIds)) {
    throw new AppError("instructorIds must be an array.", 400);
  }

  const join = await prisma.curriculumCourse.findUnique({
    where: {
      curriculumId_courseId: { curriculumId, courseId },
    },
  });

  if (!join) {
    throw new AppError(
      "This course is not part of the specified curriculum.",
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

  // Keep the syllabus instructor snapshot in sync for every unarchived
  // syllabus of this placement, not just the current academic year. Access is
  // derived from the placement itself, but the snapshot is still shown in the
  // UI, so stale copies across older years would be misleading.
  // (Relation writes aren't supported in updateMany, so update per row.)
  const syncedSyllabi = await prisma.syllabus.findMany({
    where: {
      courseId,
      curriculumId,
      OR: [{ archived: null }, { archived: false }],
    },
    select: { id: true },
  });
  await Promise.all(
    syncedSyllabi.map((syllabus) =>
      prisma.syllabus.update({
        where: { id: syllabus.id },
        data: {
          instructors: {
            set: instructorIds.map((id) => ({ id })),
          },
        },
      }),
    ),
  );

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
