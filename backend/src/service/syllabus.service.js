const { prisma } = require("../config/db");

async function listSyllabus() {
  const syllabus = await prisma.syllabus.findMany({
    select: {
      id: true,
      status: true,
      updatedAt: true,
      academicYear: true,
      semester: true,
      yearLevel: true,
      programs: {
        select: {
          id: true,
          name: true,
        },
      },
      courses: {
        select: {
          courseCode: true,
          title: true,
        },
      },
    },
  });
  return syllabus;
}

module.exports = {
  listSyllabus,
};
