"use strict";

const { prisma } = require("../../shared/lib/db");

/**
 * Decide whether a course's term load is authoritative for this instructor.
 *
 * @returns {Promise<boolean | null>} `null` when the course has no term rows
 *   for the given term. Callers then keep their existing curriculum-roster
 *   behavior. `true`/`false` means the term load exists and decides.
 */
async function resolveTermAssignment({
  courseId,
  instructorId,
  curriculumId = null,
  academicYear,
  semester,
  client = prisma,
}) {
  if (!courseId || !instructorId || !academicYear || !semester) return null;
  // Older test doubles and migration-era clients may not expose the model yet;
  // no table means no term authority, which is the fallback behavior.
  if (!client?.teachingAssignment?.findMany) return null;
  const rows = await client.teachingAssignment.findMany({
    where: { courseId, academicYear, semester },
    select: { instructorId: true, curriculumId: true, programId: true },
  });
  if (rows.length === 0) return null;

  const mine = rows.filter((row) => row.instructorId === instructorId);
  if (mine.length === 0) return false;

  // A course-level row (no program or curriculum) is the loosest assignment
  // the sync can produce; it grants the course for the term.
  if (!curriculumId || mine.some((row) => !row.curriculumId && !row.programId)) {
    return true;
  }
  if (mine.some((row) => row.curriculumId === curriculumId)) return true;

  // A shared course can be placed in several programs. A term row that carries
  // only a program still grants that program's placement, never a sibling's.
  if (!mine.some((row) => row.programId)) return false;
  const curriculum = await client.curriculum?.findUnique?.({
    where: { id: curriculumId },
    select: { programId: true },
  });
  if (!curriculum) return false;
  return mine.some((row) => row.programId === curriculum.programId);
}

async function findTermAssignmentsForInstructor({
  instructorId,
  academicYear,
  semester,
  client = prisma,
}) {
  if (!instructorId || !academicYear || !semester) return [];
  if (!client?.teachingAssignment?.findMany) return [];
  return client.teachingAssignment.findMany({
    where: { instructorId, academicYear, semester },
    select: { courseId: true, curriculumId: true, programId: true },
  });
}

async function hasTermAssignments({ academicYear, semester, client = prisma }) {
  if (!academicYear || !semester) return false;
  if (!client?.teachingAssignment?.findFirst) return false;
  const row = await client.teachingAssignment.findFirst({
    where: { academicYear, semester },
    select: { id: true },
  });
  return Boolean(row);
}

module.exports = {
  resolveTermAssignment,
  findTermAssignmentsForInstructor,
  hasTermAssignments,
};
