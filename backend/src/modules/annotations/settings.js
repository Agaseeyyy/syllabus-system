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
 * Actor-scoped read: an admin may read any program, everyone else only their
 * own. A chair of another program gets 403 and never sees a row.
 */
async function readProgramAnnotationSettingsForActor(programId, actor, client = prisma) {
  if (!actor?.id) throw new AppError("Sign in to read highlight settings.", 401);
  if (actor.role !== ROLES.ADMIN) {
    const ownProgram = await programOfActor(actor, client);
    if (!ownProgram || ownProgram !== programId) {
      throw new AppError("You cannot read highlight settings for another program.", 403);
    }
  }
  return readProgramAnnotationSettings(programId, client);
}

/** Write an externally prepared source (PDF/URL) under the same authorization. */
async function createAnnotationSource(programId, actor, prepare, client = prisma) {
  await assertCanEditAnnotationSettings(programId, actor, client);
  return prepare();
}

// Temporary generation-grounding toggle (round 23): the annotations JSON
// historically stores a bare dimensions array. New writes store an envelope
// { dimensions, generationGroundingEnabled }; every reader unwraps both
// shapes, so legacy array rows keep working and reverting the feature only
// requires setting the flag false (or letting reads fall back to defaults).
function storedDimensions(stored) {
  return Array.isArray(stored) ? stored : (stored?.dimensions ?? []);
}

function groundingEnabledFromStored(stored) {
  return !Array.isArray(stored) && stored?.generationGroundingEnabled === true;
}

async function readProgramAnnotationSettings(programId, client = prisma) {
  const settings = await client.programSyllabusSettings.findUnique({ where: { programId } });
  // A row written before the cap can hold more than eight dimensions. Clamp on
  // read (built-ins first) and report it, so the UI can surface the overflow
  // instead of loading an oversized array as if it were valid.
  const clamped = clampAnnotationDimensions(mergeAnnotationDimensions(storedDimensions(settings?.annotations)));
  return {
    programId,
    revision: settings?.revision ?? 0,
    dimensions: clamped.dimensions,
    generationGroundingEnabled: groundingEnabledFromStored(settings?.annotations),
    overflow: clamped.overflow,
    dropped: clamped.dropped,
  };
}

/** Effective dimensions for the AI pass; any failure falls back to defaults. */
async function readProgramAnnotationDimensions(programId, client = prisma) {
  if (!programId) return defaultAnnotationDimensions();
  try {
    const settings = await client.programSyllabusSettings.findUnique({ where: { programId } });
    return clampAnnotationDimensions(mergeAnnotationDimensions(storedDimensions(settings?.annotations))).dimensions;
  } catch {
    return defaultAnnotationDimensions();
  }
}

/**
 * Generation grounding (temporary, default OFF): whether generation prompts
 * may include the program's ready per-dimension sources, plus the effective
 * dimensions. Any failure read as OFF with default dimensions, so generation
 * behaviour is unchanged unless a chair explicitly enables it.
 */
async function readProgramGenerationGrounding(programId, client = prisma) {
  if (!programId) return { enabled: false, dimensions: defaultAnnotationDimensions() };
  try {
    const settings = await client.programSyllabusSettings.findUnique({ where: { programId } });
    return {
      enabled: groundingEnabledFromStored(settings?.annotations),
      dimensions: clampAnnotationDimensions(mergeAnnotationDimensions(storedDimensions(settings?.annotations))).dimensions,
    };
  } catch {
    return { enabled: false, dimensions: defaultAnnotationDimensions() };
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
    // Preserve the generation-grounding flag across dimension saves unless
    // the caller explicitly sends it (temporary feature, default OFF).
    const generationGroundingEnabled = typeof input?.generationGroundingEnabled === "boolean"
      ? input.generationGroundingEnabled
      : groundingEnabledFromStored(existing?.annotations);
    const annotations = { dimensions: stored, generationGroundingEnabled };
    if (!existing) {
      return tx.programSyllabusSettings.create({
        data: { programId, outcomes: [], chair: CHAIR_FALLBACK, annotations, updatedById: actor.id },
      });
    }
    return tx.programSyllabusSettings.update({
      where: { programId },
      data: { annotations, revision: { increment: 1 }, updatedById: actor.id },
    });
  });
}

module.exports = {
  assertCanEditAnnotationSettings,
  createAnnotationSource,
  programOfActor,
  programOfSyllabus,
  readProgramAnnotationDimensions,
  readProgramGenerationGrounding,
  readProgramAnnotationSettings,
  readProgramAnnotationSettingsForActor,
  updateProgramAnnotationSettings,
};
