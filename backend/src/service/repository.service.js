const { prisma } = require("../config/db");

async function listRepository() {
  const repository = await prisma.syllabus.findMany({
    select: {
      id: true,
      courses: {
        select: {
          courseCode: true,
          title: true,
        },
      },
      semester: true,
      status: true,
      archived: true,
      deprecated: true,
      instructors: {
        select: {
          id: true,
          name: true,
          image: true,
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
      archived: true,
    },
  });

  return repository;
}

module.exports = {
  listRepository,
};
