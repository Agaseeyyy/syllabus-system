const { prisma } = require("../config/db");

async function listRepository() {
  const repository = await prisma.syllabus.findMany({
    select: {
      id: true,
      semester: true,
      archived: true,
      deprecated: true,
      academicYear: true,
      courses: {
        select: {
          courseCode: true,
          title: true,
          instructors: {
          select: {
            id: true,
            name: true,
            image: true,
            email: true,
            },
          },
          programs: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
     
    },
    where: {
      OR: [{ archived: true }, { deprecated: true }],
    },
  });

  return repository.map((item) => ({
    id: item.id,
    courseCode: item.courses.courseCode,
    title: item.courses.title,
    semester: item.semester,
    academicYear: item.academicYear,
    archived: item.archived,
    deprecated: item.deprecated,
    instructors: item.courses.instructors,
    programs: item.courses.programs,
  }));
}

module.exports = {
  listRepository,
};
