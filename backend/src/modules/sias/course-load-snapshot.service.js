"use strict";

const { nameKey } = require("./normalize");

/**
 * Replace this run's course-load history for the programs it covers.
 *
 * The snapshot is a denormalized copy of the final roster: names are frozen so
 * a later rename, unlink, or catalog deletion cannot rewrite a past term. A
 * complete run replaces the term's rows for the covered programs; a partial run
 * only replaces the rows it can see, so a failed instructor fetch cannot erase
 * history for the courses it missed.
 */
async function captureCourseLoadSnapshots(
  tx,
  {
    term,
    placements,
    fullSnapshot,
    replacedPlacements = [],
    siasInstructorsByPlacement = new Map(),
    capturedAt = new Date(),
  },
) {
  if (!placements || placements.length === 0) return 0;

  const programIds = [
    ...new Set(placements.map((placement) => placement.programId)),
  ];
  const rows = await tx.programCourse.findMany({
    where: { programId: { in: programIds } },
    select: {
      id: true,
      programId: true,
      courseId: true,
      yearLevel: true,
      program: { select: { name: true } },
      course: { select: { courseCode: true, title: true } },
      instructors: {
        select: { id: true, name: true, siasInstructorCode: true },
      },
    },
  });
  const snapshotRows = rows.filter((row) => row.program && row.course);
  if (snapshotRows.length === 0) return 0;

  if (fullSnapshot) {
    await tx.courseLoadSnapshot.deleteMany({
      where: {
        periodCode: term.periodCode,
        programId: { in: programIds },
      },
    });
  } else {
    // A partial run keeps rows it could not see, except the generic slot a
    // mapping replaced: that row is stale by explicit user input.
    const replacedKeys = replacedPlacements.map((placement) => ({
      programId: placement.programId,
      courseId: placement.courseId,
    }));
    await tx.courseLoadSnapshot.deleteMany({
      where: {
        periodCode: term.periodCode,
        OR: [
          ...snapshotRows.map((row) => ({
            programId: row.programId,
            courseId: row.courseId,
          })),
          ...replacedKeys,
        ],
      },
    });
  }

  for (const row of snapshotRows) {
    const linkedIds = new Set(row.instructors.map((instructor) => instructor.id));
    const linkedNames = new Set(
      row.instructors.map((instructor) => nameKey(instructor.name)),
    );
    const instructors = row.instructors.map((instructor) => ({
      userId: instructor.id,
      name: instructor.name,
      siasCode: instructor.siasInstructorCode,
    }));

    // SIAS names cover instructors with no app account. Skip a name already
    // represented by the linked roster so a matched teacher is not doubled.
    for (const assignment of siasInstructorsByPlacement.get(row.id) ?? []) {
      if (!assignment.name) continue;
      if (assignment.userId && linkedIds.has(assignment.userId)) continue;
      const key = nameKey(assignment.name);
      if (key && linkedNames.has(key)) continue;
      if (key) linkedNames.add(key);
      if (assignment.userId) linkedIds.add(assignment.userId);
      instructors.push({
        userId: assignment.userId ?? null,
        name: assignment.name,
        siasCode: assignment.siasCode ?? null,
      });
    }

    await tx.courseLoadSnapshot.create({
      data: {
        periodCode: term.periodCode,
        academicYear: term.academicYear,
        semester: term.semester,
        programId: row.programId,
        programName: row.program.name,
        courseId: row.courseId,
        courseCode: row.course.courseCode,
        courseTitle: row.course.title,
        yearLevel: row.yearLevel ?? [],
        capturedAt,
        instructors: { create: instructors },
      },
    });
  }

  return snapshotRows.length;
}

module.exports = { captureCourseLoadSnapshots };
