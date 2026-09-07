const { prisma } = require("../../../shared/lib/db");
const { AppError } = require("../../../shared/utils/AppError");

async function findSyllabusOrThrow(syllabusId) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
  });

  if (!syllabus) throw new AppError("Syllabus not found.", 404);

  return syllabus;
}

async function markChecked({ syllabusId, actorId } = {}) {
  const syllabus = await findSyllabusOrThrow(syllabusId);

  if (syllabus.status !== "APPROVED")
    throw new AppError("Only approved syllabi can be checked.", 400);
  if (syllabus.checkedAt)
    throw new AppError("Syllabus has already been checked.", 400);

  const [updated] = await prisma.$transaction([
    prisma.syllabus.update({
      where: { id: syllabusId },
      data: { checkedAt: new Date() },
    }),
    prisma.activityLogs.create({
      data: {
        syllabusId,
        actorId,
        action: "CHECKED",
      },
    }),
  ]);

  return updated;
}

async function returnForRevision({ syllabusId, actorId, note } = {}) {
  const syllabus = await findSyllabusOrThrow(syllabusId);

  if (!syllabus.checkedAt && syllabus.status !== "APPROVED")
    throw new AppError("Syllabus is not in the print queue.", 400);

  const [updated] = await prisma.$transaction([
    prisma.syllabus.update({
      where: { id: syllabusId },
      data: { checkedAt: null, status: "REVISION" },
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
  markChecked,
  returnForRevision,
};
