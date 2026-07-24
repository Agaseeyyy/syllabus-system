const { prisma } = require("../../config/db");

async function get() {
  const settings = await prisma.systemSettings.findUnique({
    where: { id: "default" },
  });

  if (!settings) {
    return prisma.systemSettings.create({
      data: { id: "default", academicYear: "", semester: "" },
    });
  }

  return settings;
}

async function update({ academicYear, semester }) {
  const data = {};
  if (academicYear !== undefined) data.academicYear = academicYear;
  if (semester !== undefined) data.semester = semester;

  return prisma.systemSettings.upsert({
    where: { id: "default" },
    create: { id: "default", ...data },
    update: data,
  });
}

module.exports = { get, update };
