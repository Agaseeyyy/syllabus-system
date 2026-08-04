const { prisma } = require("../../../config/db");
const { AppError } = require("../../../utils/AppError");

async function findSyllabusOrThrow(syllabusId) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
  });

  if (!syllabus) throw new AppError("Syllabus not found", 404);

  return syllabus;
}

async function finalize({ syllabusId, actorId } = {}) {
  const syllabus = await findSyllabusOrThrow(syllabusId);

  if (syllabus.status !== "APPROVED")
    throw new AppError("Only approved syllabi can be finalized", 400);
  if (syllabus.finalizedAt)
    throw new AppError("Syllabus is already finalized", 400);

  const [updated] = await prisma.$transaction([
    prisma.syllabus.update({
      where: { id: syllabusId },
      data: { finalizedAt: new Date() },
    }),
    prisma.activityLogs.create({
      data: {
        syllabusId,
        actorId,
        action: "FINALIZED",
      },
    }),
  ]);

  return updated;
}

async function release({ syllabusId, actorId } = {}) {
  const syllabus = await findSyllabusOrThrow(syllabusId);

  if (!syllabus.finalizedAt)
    throw new AppError("Syllabus must be finalized before release", 400);
  if (syllabus.releasedAt)
    throw new AppError("Syllabus is already released", 400);

  const [updated] = await prisma.$transaction([
    prisma.syllabus.update({
      where: { id: syllabusId },
      data: { releasedAt: new Date() },
    }),
    prisma.activityLogs.create({
      data: {
        syllabusId,
        actorId,
        action: "RELEASED",
      },
    }),
  ]);

  return updated;
}

async function returnToQueue({ syllabusId, actorId, note } = {}) {
  const syllabus = await findSyllabusOrThrow(syllabusId);

  if (!syllabus.finalizedAt && !syllabus.releasedAt)
    throw new AppError("Syllabus is not in the finalization pipeline", 400);

  const [updated] = await prisma.$transaction([
    prisma.syllabus.update({
      where: { id: syllabusId },
      data: { finalizedAt: null, releasedAt: null },
    }),
    prisma.activityLogs.create({
      data: {
        syllabusId,
        actorId,
        action: "REJECTED",
        note,
      },
    }),
  ]);

  return updated;
}

module.exports = {
  finalize,
  release,
  returnToQueue,
};
