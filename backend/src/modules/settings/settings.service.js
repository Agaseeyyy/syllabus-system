const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const { buildSharedStandardsUpdate } = require("./standards.service");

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

function buildData({ academicYear, semester, termWeeks, syllabusDeadlineAt }) {
  const data = {};
  if (typeof academicYear === "string") {
    // Allow "" (first-time unset state); reject any other malformed value.
    if (academicYear !== "") {
      const match = academicYear.match(/^(\d{4})-(\d{4})$/);
      if (!match) {
        throw new AppError("academicYear must be formatted as YYYY-YYYY.", 400);
      }
      const start = parseInt(match[1], 10);
      const end = parseInt(match[2], 10);
      if (end !== start + 1) {
        throw new AppError("academicYear end must be one greater than its start.", 400);
      }
    }
    data.academicYear = academicYear;
  }
  if (typeof semester === "string" && semester.trim()) data.semester = semester.trim();
  const weeks = Number(termWeeks);
  if (Number.isInteger(weeks) && weeks >= 1 && weeks <= 52) data.termWeeks = weeks;
  if (syllabusDeadlineAt !== undefined) {
    if (syllabusDeadlineAt === null) {
      data.syllabusDeadlineAt = null;
    } else {
      const parsed = new Date(syllabusDeadlineAt);
      if (Number.isNaN(parsed.getTime())) {
        throw new AppError("syllabusDeadlineAt must be a valid date or null.", 400);
      }
      data.syllabusDeadlineAt = parsed;
    }
  }
  return data;
}

async function applyUpdate(data, client = prisma) {
  if (data.standardsRevision !== undefined) {
    const updated = await client.systemSettings.updateMany({
      where: { id: "default", standardsRevision: data.standardsRevision - 1 }, data,
    });
    if (updated.count !== 1) throw new AppError("Shared standards changed. Reload before saving.", 409);
    return client.systemSettings.findUnique({ where: { id: "default" } });
  }
  return client.systemSettings.upsert({
    where: { id: "default" },
    update: data,
    create: { id: "default", ...data },
  });
}

async function update({ academicYear, semester, termWeeks, syllabusDeadlineAt }) {
  return applyUpdate(buildData({ academicYear, semester, termWeeks, syllabusDeadlineAt }));
}

// Syllabus creation and submission stop once the configured deadline passes.
// ADMIN bypasses the window, so callers pass their own role check as allowAdmin.
async function assertSyllabusWindowOpen({ allowAdmin } = {}) {
  if (allowAdmin) return;
  const settings = await get();
  const deadline = settings.syllabusDeadlineAt;
  if (!deadline) return;
  if (new Date(deadline).getTime() > Date.now()) return;
  throw new AppError(
    `The syllabus window for ${settings.academicYear} ${settings.semester} closed on ${new Date(
      deadline,
    ).toISOString().slice(0, 10)}.`,
    403,
  );
}

async function updateWithTermArchive({
  academicYear,
  semester,
  termWeeks,
  syllabusDeadlineAt,
  archiveOldTerm = true,
  defaultTemplateId, sharedSignatories, gradingProfiles, requirementSchedules, standardsRevision,
}) {
  const previous = await get();
  const data = {
    ...buildData({ academicYear, semester, termWeeks, syllabusDeadlineAt }),
    ...await buildSharedStandardsUpdate({ defaultTemplateId, sharedSignatories, gradingProfiles, requirementSchedules, standardsRevision }),
  };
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

module.exports = { get, update, updateWithTermArchive, assertSyllabusWindowOpen };
