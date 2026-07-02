const { calculateContentCompletion } = require("../../utils/dashboard.util");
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
        gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 2000), // Last 30 days
      },
      courses: {
        instructors: {
          some: {
            id: userId,
          },
        },
      },
      OR: [
        { archived: null },
        { deprecated: null },
        { archived: false },
        { deprecated: false },
      ],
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

module.exports = {
  instructorDashboard,
};
