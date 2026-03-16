const { prisma } = require("../config/db");

async function listSyllabus() {
  const syllabus = await prisma.template.findMany();
  return syllabus;
}

module.exports = {
  listSyllabus,
};
