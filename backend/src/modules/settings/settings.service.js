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

function buildData({ academicYear, semester, termWeeks }) {
  const data = {};
  if (typeof academicYear === "string") data.academicYear = academicYear;
  if (typeof semester === "string" && semester.trim()) data.semester = semester.trim();
  const weeks = Number(termWeeks);
  if (Number.isInteger(weeks) && weeks >= 1 && weeks <= 52) data.termWeeks = weeks;
  return data;
}

async function applyUpdate(data, client = prisma) {
  return client.systemSettings.upsert({
    where: { id: "default" },
    update: data,
    create: { id: "default", ...data },
  });
}

async function update({ academicYear, semester, termWeeks }) {
  return applyUpdate(buildData({ academicYear, semester, termWeeks }));
}

async function updateWithTermArchive({
  academicYear,
  semester,
  termWeeks,
  archiveOldTerm = true,
}) {
  const previous = await get();
  const data = buildData({ academicYear, semester, termWeeks });
  const nextYear = data.academicYear ?? previous.academicYear;
  const nextSemester = data.semester ?? previous.semester;
  const yearChanged = nextYear !== previous.academicYear;
  const semesterChanged = nextSemester !== previous.semester;
  const termChanged = yearChanged || semesterChanged;

  // An unset previous year is a first-time configuration, not a rollover.
  const shouldArchive = termChanged && archiveOldTerm && previous.academicYear !== "";

  if (!shouldArchive) {
    const settings = await applyUpdate(data);
    return { settings, archivedCount: 0, termChanged };
  }

  // Lazy require keeps the load order acyclic: settings -> repository ->
  // syllabus -> settings would otherwise return partially-initialized modules.
  const { archiveTermSyllabi } = require("../repository");
  // A year change sweeps every semester of the old year; a semester change
  // stays scoped to the old year's semester.
  const scope = yearChanged
    ? { academicYear: previous.academicYear }
    : { academicYear: previous.academicYear, semester: previous.semester };

  const { settings, archivedCount } = await prisma.$transaction(async (tx) => ({
    archivedCount: await archiveTermSyllabi({ ...scope, client: tx }),
    settings: await applyUpdate(data, tx),
  }));
  return { settings, archivedCount, termChanged };
}

module.exports = { get, update, updateWithTermArchive };
