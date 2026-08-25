const { prisma } = require("../../shared/lib/db");

async function get() {
  let settings = await prisma.systemSettings.findUnique({
    where: { id: "default" },
  });
  if (!settings) {
    settings = await prisma.systemSettings.create({
      data: { id: "default", academicYear: "", semester: "1st Semester", termWeeks: 18 },
    });
  }
  return settings;
}

async function update({ academicYear, semester, termWeeks }) {
  const data = {};
  if (typeof academicYear === "string") data.academicYear = academicYear;
  if (typeof semester === "string" && semester.trim()) data.semester = semester.trim();
  const weeks = Number(termWeeks);
  if (Number.isInteger(weeks) && weeks >= 1 && weeks <= 52) data.termWeeks = weeks;
  return prisma.systemSettings.upsert({
    where: { id: "default" },
    update: data,
    create: { id: "default", ...data },
  });
}

module.exports = { get, update };
