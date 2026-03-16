const { prisma } = require("../config/db");

async function listTemplates() {
  const templates = await prisma.template.findMany();

  return templates;
}

module.exports = {
  listTemplates,
};
