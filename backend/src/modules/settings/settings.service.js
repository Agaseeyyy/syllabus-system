const { prisma } = require("../../shared/lib/db");

async function get() {
  const settings = await prisma.systemSettings.findUnique({
    where: { id: "default" },
  });

  if (!settings) {
    return prisma.systemSettings.create({
      data: { id: "default", academicYear: "" },
    });
  }

  return settings;
}

async function update({ academicYear }) {
  const data = {};
  if (academicYear !== undefined) data.academicYear = academicYear;

  return prisma.systemSettings.upsert({
    where: { id: "default" },
    create: { id: "default", ...data },
    update: data,
  });
}

module.exports = { get, update };
