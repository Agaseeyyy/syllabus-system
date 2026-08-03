const { calculateContentCompletion } = require("./utils/completion");
const { listUsers } = require("../users/users.service");
const { prisma } = require("../../config/db");

async function instructorDashboard({ userId }) {
  const recentSyllabus = await prisma.syllabus.findMany({
    select: {
      id: true,
      status: true,
      updatedAt: true,
      contents: true,
      courses: {
        select: {
          courseCode: true,
          title: true,
        },
      },
    },
    where: {
      updatedAt: {
        gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Last 30 days
      },
      courses: {
        curriculum: {
          some: {
            instructors: {
              some: {
                id: userId,
              },
            },
          },
        },
      },
      OR: [{ archived: null }, { archived: false }],
    },
    orderBy: {
      updatedAt: "desc",
    },
    take: 5,
    // skip: 5,
  });

  return recentSyllabus.map((item) => ({
    id: item.id,
    status: item.status,
    updatedAt: item.updatedAt.toISOString(),
    courseCode: item.courses.courseCode,
    title: item.courses.title,
    completionPercentage: calculateContentCompletion(item.contents),
  }));
}

async function programChairDashboard() {
  const [faculty, recentRevisions] = await Promise.all([
    listUsers("INSTRUCTOR"),
    prisma.syllabus.findMany({
      where: {
        OR: [{ archived: null }, { archived: false }],
      },
      select: {
        id: true,
        status: true,
        updatedAt: true,
        courses: {
          select: {
            courseCode: true,
            title: true,
          },
        },
        instructors: {
          select: { name: true },
          take: 1,
        },
      },
      orderBy: {
        updatedAt: "desc",
      },
      take: 8,
    }),
  ]);

  return {
    faculty,
    recentRevisions: recentRevisions.map((syllabus) => ({
      id: syllabus.id,
      status: syllabus.status,
      courseCode: syllabus.courses.courseCode,
      courseTitle: syllabus.courses.title,
      facultyName: syllabus.instructors[0]?.name ?? "Unknown Faculty",
      updatedAt: syllabus.updatedAt.toISOString(),
    })),
  };
}

module.exports = {
  instructorDashboard,
  programChairDashboard,
};
