const { prisma } = require("../config/db");

async function findCoursesAsLookup({ instructorId }) {
  const courses = await prisma.courses.findMany({
    select: {
      id: true,
      courseCode: true,
      title: true,
      units: true,
      classes: true,
    },
    where: {
      instructors: {
        some: {
          id: instructorId,
        },
      },
    },
  });
  return courses;
}

module.exports = {
  findCoursesAsLookup,
};
