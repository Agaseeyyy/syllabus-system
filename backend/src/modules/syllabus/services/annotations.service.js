"use strict";

// Explicit author action ("Annotate draft"): run the same AI pass generation
// uses over the current contents. Opt-in only — nothing calls this on a timer,
// on save or on load — and non-blocking by contract: a model failure returns
// the posted contents untouched with a short issue list.

const { AppError } = require("../../../shared/utils/AppError");
const { prisma } = require("../../../shared/lib/db");
const { AI_ANNOTATION_ENABLED, mapDocumentAnnotations } = require("../../annotations");

async function annotateSyllabusContents(id, user, suppliedContents, client = prisma) {
  const syllabus = await require("../syllabus.service").findSyllabusById(id, user);
  if (!["DRAFT", "REVISION"].includes(syllabus.status)) {
    throw new AppError("Automatic annotation is available for editable drafts.", 400);
  }

  const contents = suppliedContents ?? syllabus.contents;
  const result = await mapDocumentAnnotations(contents, syllabus.template?.structure, {
    programId: syllabus.programId ?? syllabus.template?.programId,
    syllabusId: id,
  });

  // Count every key the pass applied, configured customs included; the
  // built-ins keep their zero entries for existing consumers.
  const applied = { sdg: 0, gad: 0, ai: 0 };
  for (const mapping of result.mappings) {
    for (const annotation of mapping.annotations ?? []) {
      if (typeof annotation.key === "string" && annotation.key) {
        applied[annotation.key] = (applied[annotation.key] ?? 0) + 1;
      }
    }
  }

  // Persist server-side. A locked/read-only cell is never a registered form
  // field, so a client save can omit it; writing the mapped contents here, under
  // the same `updatedAt` the pass read, keeps every mark and cannot clobber a
  // concurrent edit (the update matches zero rows instead).
  let persisted = false;
  let updatedAt = null;
  const annotationEnabled = AI_ANNOTATION_ENABLED !== false;
  if (result.mappings.length > 0 && annotationEnabled) {
    const written = await client.syllabus.updateMany({
      where: {
        id,
        status: { in: ["DRAFT", "REVISION"] },
        archived: false,
        updatedAt: syllabus.updatedAt,
      },
      data: { contents: result.contents, updatedAt: new Date() },
    });
    persisted = written.count === 1;
    if (persisted) {
      const row = await client.syllabus.findUnique({ where: { id }, select: { updatedAt: true } });
      updatedAt = row?.updatedAt ?? null;
    }
  }

  // The kill switch is a state, not a silent no-op: the caller greys the action
  // out instead of reporting "0 marks applied" as a success.
  return {
    contents: result.contents,
    applied,
    issues: result.issues,
    mappingCount: result.mappings.length,
    disabled: !AI_ANNOTATION_ENABLED,
    persisted,
    updatedAt,
  };
}

module.exports = { annotateSyllabusContents };
