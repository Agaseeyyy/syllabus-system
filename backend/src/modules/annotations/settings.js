"use strict";

// PC-configurable highlight dimensions: read/merge + whole-array write.
// Authorization is Program Chair of that program, or admin (dean staff and
// instructors are read-only here, and an instructor of any program is refused).

const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const { ROLES } = require("../../shared/constants/roles");
const {
  ANNOTATION_MAX_DIMENSIONS,
  AnnotationSettingsSchema,
  annotationFieldErrors,
  defaultAnnotationDimensions,
  clampAnnotationDimensions,
  mergeAnnotationDimensions,
} = require("@syllabus-system/shared");

const CHAIR_FALLBACK = { name: "", designation: "Program Chair" };

function fieldErrors(list) {
  const error = new AppError("Check the highlighted fields.", 422);
  error.fieldErrors = list;
  return error;
}

function fieldErrorsFrom(zodError) {
  return fieldErrors(annotationFieldErrors(zodError));
}

async function programOfActor(actor, client) {
  if (!actor?.id) return null;
  const user = await client.user.findUnique({ where: { id: actor.id }, select: { programId: true } });
  return user?.programId ?? null;
}

async function assertCanEditAnnotationSettings(programId, actor, client = prisma) {
  if (!actor?.id) throw new AppError("Sign in to change highlight settings.", 401);
  if (actor.role === ROLES.ADMIN) return;
  if (actor.role !== ROLES.PC) {
    throw new AppError("Only the program chair or an administrator can change highlight settings.", 403);
  }
  const ownProgram = await programOfActor(actor, client);
  if (!ownProgram || ownProgram !== programId) {
    throw new AppError("You cannot change highlight settings for another program.", 403);
  }
}

async function programOfSyllabus(syllabusId, client = prisma) {
  if (!syllabusId) return null;
  try {
    const syllabus = await client.syllabus.findUnique({ where: { id: syllabusId }, select: { programId: true } });
    return syllabus?.programId ?? null;
  } catch {
    return null;
  }
}

/**
 * Whether the actor owns or is assigned to a syllabus in this program. An
 * instructor's own user.programId is usually unset (assignment lives on the
 * syllabus), so this is what lets them load the dimensions their editor
 * renders marks from.
 */
async function hasSyllabusInProgram(programId, actor, client = prisma) {
  if (!actor?.id || typeof client?.syllabus?.findFirst !== "function") return false;
  const syllabus = await client.syllabus.findFirst({
    where: {
      programId,
      OR: [{ creatorId: actor.id }, { instructors: { some: { id: actor.id } } }],
    },
    select: { id: true },
  });
  return Boolean(syllabus);
}

/**
 * Actor-scoped read. An admin reads any program, and so does dean-staff: STAFF
 * works the print queue, which holds approved and pending syllabi from every
 * program, so a staff member must be able to load the dimensions for whatever
 * program's draft they are reviewing or printing. Everyone else may read only
 * their own program, or a program they hold a syllabus in (the assigned
 * instructor editing that program's draft); a chair of another program with no
 * such syllabus gets 403 and never sees a row. Writes stay chair-only.
 */
async function readProgramAnnotationSettingsForActor(programId, actor, client = prisma) {
  if (!actor?.id) throw new AppError("Sign in to read highlight settings.", 401);
  const readsAnyProgram = actor.role === ROLES.ADMIN || actor.role === ROLES.STAFF;
  if (!readsAnyProgram) {
    const ownProgram = await programOfActor(actor, client);
    if (ownProgram !== programId && !(await hasSyllabusInProgram(programId, actor, client))) {
      throw new AppError("You cannot read highlight settings for another program.", 403);
    }
  }
  return readProgramAnnotationSettings(programId, client);
}

async function readProgramAnnotationSettings(programId, client = prisma) {
  const settings = await client.programSyllabusSettings.findUnique({ where: { programId } });
  // A row written before the cap can hold more than eight dimensions. Clamp on
  // read (built-ins first) and report it, so the UI can surface the overflow
  // instead of loading an oversized array as if it were valid.
  const clamped = clampAnnotationDimensions(mergeAnnotationDimensions(settings?.annotations));
  return {
    programId,
    revision: settings?.revision ?? 0,
    dimensions: clamped.dimensions,
    overflow: clamped.overflow,
    dropped: clamped.dropped,
  };
}

/** Effective dimensions for the AI pass; any failure falls back to defaults. */
async function readProgramAnnotationDimensions(programId, client = prisma) {
  if (!programId) return defaultAnnotationDimensions();
  try {
    const settings = await client.programSyllabusSettings.findUnique({ where: { programId } });
    return clampAnnotationDimensions(mergeAnnotationDimensions(settings?.annotations)).dimensions;
  } catch {
    return defaultAnnotationDimensions();
  }
}

async function updateProgramAnnotationSettings(programId, input, actor, client = prisma) {
  // Authorization is enforced here, not only at the route: no caller can write
  // another program's settings (and no row is created for it).
  await assertCanEditAnnotationSettings(programId, actor, client);

  const parsed = AnnotationSettingsSchema.safeParse(input?.dimensions);
  if (!parsed.success) throw fieldErrorsFrom(parsed.error);

  // Validate the MERGED result: a write that would push the program past the
  // cap is refused instead of having dimensions dropped on the way in.
  const stored = mergeAnnotationDimensions(parsed.data);
  if (stored.length > ANNOTATION_MAX_DIMENSIONS) {
    throw fieldErrors([{ path: "dimensions", message: `At most ${ANNOTATION_MAX_DIMENSIONS} dimensions per program, including the three built-ins (${stored.length} after merge).` }]);
  }

  return client.$transaction(async tx => {
    const existing = await tx.programSyllabusSettings.findUnique({ where: { programId } });
    if (!existing) {
      return tx.programSyllabusSettings.create({
        data: { programId, outcomes: [], chair: CHAIR_FALLBACK, annotations: stored, updatedById: actor.id },
      });
    }
    return tx.programSyllabusSettings.update({
      where: { programId },
      data: { annotations: stored, revision: { increment: 1 }, updatedById: actor.id },
    });
  });
}

module.exports = {
  assertCanEditAnnotationSettings,
  programOfActor,
  programOfSyllabus,
  readProgramAnnotationDimensions,
  readProgramAnnotationSettings,
  readProgramAnnotationSettingsForActor,
  updateProgramAnnotationSettings,
};
