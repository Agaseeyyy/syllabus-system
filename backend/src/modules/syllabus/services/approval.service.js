const { prisma } = require("../../../shared/lib/db");
const { computeAnnotationCoverage } = require("@syllabus-system/shared");
const { AppError } = require("../../../shared/utils/AppError");
const { ROLES } = require("../../../shared/constants/roles");
const settingsService = require("../../settings");
const { assertSyllabusEditor, canViewSyllabus, warmSyllabusPreviewCache } = require("../syllabus.service");

// Render warm-up runs after the transition commits, off the request path:
// it queues at background priority in the render cache and must never
// throw into (or delay) submit/approve.
function warmPreviewInBackground(syllabusId) {
  setImmediate(() => {
    warmSyllabusPreviewCache(syllabusId).catch((err) => {
      console.error(`Render warm-up failed for syllabus ${syllabusId}:`, err?.message ?? err);
    });
  });
}
const { freezeCourseMetadata } = require("./course-metadata-freeze");

async function submitForReview({ syllabusId, actorId } = {}) {
  // The submit route hands this function only an actor id, so the ADMIN
  // window bypass needs a role lookup here.
  const actor = await prisma.user.findUnique({
    where: { id: actorId },
    select: { role: true },
  });
  await settingsService.assertSyllabusWindowOpen({
    allowAdmin: actor?.role === ROLES.ADMIN,
  });

  const { persistResolvedStandards } = require("./standards.service");
  const syllabus = await prisma.$transaction(async tx => {
    const current = await tx.syllabus.findUnique({
      where: { id: syllabusId },
      include: { instructors: { select: { id: true } }, template: true },
    });
    if (!current || current.archived || !["DRAFT", "REVISION"].includes(current.status)) {
      throw new AppError("Only an editable draft can be submitted for review.", 400);
    }
    await assertSyllabusEditor(current, { id: actorId, role: actor?.role }, tx);
    require("../../sdg").assertCourseSdgSelection(current.template.structure, current.choiceSelections, current.contents);
    await persistResolvedStandards(syllabusId, { client: tx, strict: true });
    await freezeCourseMetadata(tx, syllabusId);
    const submitted = await tx.syllabus.update({ where: { id: syllabusId }, data: { status: "PENDING" } });
    await tx.activityLogs.create({ data: { syllabusId, actorId, action: "SUBMITTED" } });
    return submitted;
  }, { isolationLevel: "Serializable" });

  warmPreviewInBackground(syllabusId);
  return syllabus;
}

/**
 * Manual annotation coverage for the submit response. Deliberately a read-only
 * derivation: SDG/GAD/AI marks never gate a submission, so the caller reports
 * what is unmarked and the instructor decides. Returns null when the payload
 * cannot be read — a coverage failure must never surface as a submit error.
 */
function readAnnotationCoverage(syllabus) {
  try {
    return computeAnnotationCoverage(syllabus?.contents ?? null);
  } catch (err) {
    console.error("Could not derive annotation coverage for a submitted syllabus:", err);
    return null;
  }
}

async function approveSyllabus({ syllabusId, actorId, note } = {}) {
  const syllabus = await prisma.$transaction(async (tx) => {
    await freezeCourseMetadata(tx, syllabusId);
    const approved = await tx.syllabus.update({
      where: { id: syllabusId },
      data: { status: "APPROVED" },
    });
    await tx.activityLogs.create({
      data: {
        syllabusId,
        actorId,
        action: "APPROVED",
        note,
      },
    });
    return approved;
  });

  warmPreviewInBackground(syllabusId);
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
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
    select: {
      creatorId: true,
      courseId: true,
      programId: true,
      instructors: { select: { id: true } },
    },
  });
  if (!syllabus) throw new AppError("Syllabus not found.", 404);
  await assertSyllabusEditor(syllabus, { id: actorId });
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
      programId: true,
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
  readAnnotationCoverage,
  approveSyllabus,
  requestRevision,
  resolveRevisions,
  listComments,
};
