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
  return syllabus.map((item) => {
    return {
      id: item.id,
      status: item.status,
      updatedAt: item.updatedAt,
      academicYear: item.academicYear,
      semester: item.semester,
      yearLevel: item.yearLevel,
      programId: item.programs.id,
      programName: item.programs.name,
      courseCode: item.courses.courseCode,
      title: item.courses.title,
    };
  });
}

module.exports = {
  listSyllabus,
};
