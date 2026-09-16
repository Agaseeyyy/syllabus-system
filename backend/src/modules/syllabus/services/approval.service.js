const { prisma } = require("../../../shared/lib/db");
const { AppError } = require("../../../shared/utils/AppError");
const { canViewSyllabus } = require("../syllabus.service");

async function submitForReview({ syllabusId, actorId } = {}) {
  const [syllabus] = await prisma.$transaction([
    prisma.syllabus.update({
      where: { id: syllabusId },
      data: { status: "PENDING" },
    }),
    prisma.activityLogs.create({
      data: {
        syllabusId,
        actorId,
        action: "SUBMITTED",
      },
    }),
  ]);

  return syllabus;
}

async function approveSyllabus({ syllabusId, actorId, note } = {}) {
  const [syllabus] = await prisma.$transaction([
    prisma.syllabus.update({
      where: { id: syllabusId },
      data: { status: "APPROVED" },
    }),
    prisma.activityLogs.create({
      data: {
        syllabusId,
        actorId,
        action: "APPROVED",
        note,
      },
    }),
  ]);

  return syllabus;
}

async function requestRevision({ syllabusId, actorId, notes } = {}) {
  const [syllabus] = await prisma.$transaction([
    prisma.syllabus.update({
      where: { id: syllabusId },
      data: { status: "REVISION" },
    }),
    prisma.activityLogs.createMany({
      data: Array.isArray(notes)
        ? notes.map((note) => ({
            syllabusId,
            actorId,
            action: "REVISION_REQUESTED",
            sectionPath: note.sectionPath,
            note: note.message,
            anchorJson: note.anchorJson ?? undefined,
          }))
        : [],
    }),
  ]);

  return syllabus;
}

async function resolveRevisions({ syllabusId, activityLogId, actorId } = {}) {
  return prisma.activityLogs.create({
    data: {
      syllabusId,
      actorId,
      action: "REVISION_RESOLVED",
      resolvedById: activityLogId,
    },
  });
}

async function listComments({ syllabusId, actor } = {}) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
    select: {
      creatorId: true,
      courseId: true,
      curriculumId: true,
      instructors: { select: { id: true } },
    },
  });

  if (!syllabus) throw new AppError("Syllabus not found.", 404);
  if (!(await canViewSyllabus(syllabus, actor))) {
    throw new AppError("Not authorized to view this syllabus.", 403);
  }

  return prisma.activityLogs.findMany({
    where: {
      syllabusId,
      action: { in: ["REVISION_REQUESTED", "REVISION_RESOLVED", "REJECTED"] },
    },
    include: {
      actor: {
        select: { name: true, image: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });
}

module.exports = {
  submitForReview,
  approveSyllabus,
  requestRevision,
  resolveRevisions,
  listComments,
};
