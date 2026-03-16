const { prisma } = require("../config/db");

async function listRepository() {
  const repository = await prisma.syllabus.findMany({
    where: {
      archived: true,
    },
  });

  return repository;
}

module.exports = {
  listRepository,
};
