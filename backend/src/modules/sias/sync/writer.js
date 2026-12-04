"use strict";

const { captureCourseLoadSnapshots } = require("./snapshot");
const { planPlacements } = require("./placement-plan");
const { planClassComponents } = require("./class-plan");
const { planRosterLinks } = require("./roster-plan");

/** Apply one RPA plan inside a transaction. */
async function writeRpaSync(tx, {
  scoped,
  coursePlan,
  courses,
  placementRows,
  programs,
  settings,
  term,
  electivePlan,
  subjectRows,
  overwriteManualCourses,
  fullSnapshot,
  stats,
  matchableUsers,
  syncedAt,
  failures,
  actorId,
  codes,
}) {
  await tx.$executeRawUnsafe(
    "SELECT pg_advisory_xact_lock(hashtext('sias-rpa-sync'))",
  );

  const createdIds = [];
  const duplicateCourses = [];
  for (const course of coursePlan.coursesToCreate) {
    const existing = await tx.courses.findFirst({
      where: {
        courseCode: {
          equals: String(course.courseCode ?? "").trim(),
          mode: "insensitive",
        },
      },
      select: { id: true, courseCode: true, title: true, manualOverride: true },
    });
    if (existing) {
      duplicateCourses.push({
        code: course.courseCode,
        title: course.title,
        existingId: existing.id,
        existingTitle: existing.title,
      });
      const sameTitle =
        String(existing.title ?? "").trim().toLowerCase() ===
        String(course.title ?? "").trim().toLowerCase();
      if (sameTitle) {
        courses.push({
          ...course,
          id: existing.id,
          courseCode: existing.courseCode,
          title: existing.title,
          manualOverride: existing.manualOverride,
        });
      }
      continue;
    }
    const created = await tx.courses.create({ data: course });
    createdIds.push(created.id);
    // Keep the local catalog in sync so roster rows map to the new ids.
    courses.push({ ...course, id: created.id });
  }
  stats.coursesCreated = createdIds.length;
  stats.duplicateCourses = duplicateCourses.length;

  for (const update of coursePlan.courseUpdates) {
    const { id, ...data } = update;
    await tx.courses.update({ where: { id }, data });
    const current = courses.find((course) => course.id === id);
    if (current) Object.assign(current, data);
  }
  stats.coursesUpdated = coursePlan.courseUpdates.length;

  const placementPlan = scoped
    ? { placements: [], skipped: [] }
    : planPlacements({
        subjectRows: placementRows,
        courses,
        programs,
        semester: settings?.semester || term.semester,
      });
  stats.placementsSkipped = placementPlan.skipped.length;

  if (placementPlan.placements.length > 0) {
    const coveredProgramIds = [
      ...new Set(
        placementPlan.placements.map((placement) => placement.programId),
      ),
    ];
    const existingPlacements = await tx.programCourse.findMany({
      where: { programId: { in: coveredProgramIds } },
      select: {
        id: true,
        programId: true,
        courseId: true,
        yearLevel: true,
        semester: true,
      },
    });
    const existingPlacementByKey = new Map(
      existingPlacements.map((placement) => [
        `${placement.programId}|${placement.courseId}`,
        placement,
      ]),
    );
    for (const placement of placementPlan.placements) {
      const key = `${placement.programId}|${placement.courseId}`;
      const current = existingPlacementByKey.get(key);
      if (!current) {
        await tx.programCourse.create({ data: placement });
        stats.placementsCreated += 1;
        continue;
      }
      const currentYears = [...current.yearLevel].sort((a, b) => a - b);
      const sameYears =
        currentYears.length === placement.yearLevel.length &&
        currentYears.every((year, index) => year === placement.yearLevel[index]);
      if (sameYears && current.semester === placement.semester) {
        stats.placementsUnchanged += 1;
        continue;
      }
      await tx.programCourse.update({
        where: { id: current.id },
        data: {
          yearLevel: placement.yearLevel,
          semester: placement.semester,
        },
      });
      stats.placementsUpdated += 1;
    }

    // A complete run replaces the plan for covered programs. A partial run keeps
    // stale rows because it could not see them. A mapped elective is explicit input.
    const plannedKeys = new Set(
      placementPlan.placements.map(
        (placement) => `${placement.programId}|${placement.courseId}`,
      ),
    );
    const replacedKeys = new Set(
      electivePlan.replacedPlacements.map(
        (placement) => `${placement.programId}|${placement.courseId}`,
      ),
    );
    const staleIds = existingPlacements
      .filter((placement) => {
        const key = `${placement.programId}|${placement.courseId}`;
        if (plannedKeys.has(key)) return false;
        return fullSnapshot || replacedKeys.has(key);
      })
      .map((placement) => placement.id);
    if (staleIds.length > 0) {
      await tx.programCourse.deleteMany({ where: { id: { in: staleIds } } });
      stats.placementsRemoved = staleIds.length;
    }
  }

  // Membership outlives the placement. A deleted stale placement still
  // leaves the course in the program catalog.
  if (placementPlan.placements.length > 0) {
    await tx.programCourseCatalog.createMany({
      data: placementPlan.placements.map(({ programId, courseId }) => ({
        programId,
        courseId,
      })),
      skipDuplicates: true,
    });
  }

  const classComponentPlan = scoped
    ? { writes: [], conflicts: [], skippedManual: 0 }
    : planClassComponents({
        subjectRows,
        courses,
        overwriteManualCourses: Boolean(overwriteManualCourses),
      });
  stats.classComponentConflicts = classComponentPlan.conflicts.length;
  stats.classComponentsSkippedManual = classComponentPlan.skippedManual;

  // Only courses with consistent LEC/LAB hours and write permission are
  // rewritten. Conflicting or manually curated courses keep their rows.
  for (const write of classComponentPlan.writes) {
    await tx.classComponent.deleteMany({ where: { courseId: write.courseId } });
    await tx.classComponent.createMany({
      data: write.components.map((component) => ({ courseId: write.courseId, ...component })),
    });
    stats.classComponentsUpdated += write.components.length;
  }

  // SIAS adds instructors to the standing roster. A full run uses the placements
  // it just seated. A scoped run uses existing placements only.
  const allPlacements = await tx.programCourse.findMany({
    where: { courseId: { in: courses.map((course) => course.id) } },
    select: {
      id: true,
      courseId: true,
      programId: true,
      instructors: { select: { id: true } },
    },
  });
  const plannedPlacementKeys = new Set(
    placementPlan.placements.map(
      (placement) => `${placement.programId}|${placement.courseId}`,
    ),
  );
  const rosterPlacements = scoped
    ? allPlacements
    : allPlacements.filter((placement) =>
        plannedPlacementKeys.has(`${placement.programId}|${placement.courseId}`),
      );
  const rosterPlan = planRosterLinks({
    subjectRows: placementRows,
    courses,
    users: matchableUsers,
    programs,
    placements: rosterPlacements,
  });
  stats.rosterLinks = rosterPlan.links.length;
  stats.unmatchedInstructors = rosterPlan.unmatchedInstructors.length;
  stats.unmatchedSubjects = rosterPlan.unmatchedSubjects.length;
  stats.unrecognizedRows = rosterPlan.unrecognizedRows;

  const rosterById = new Map(
    rosterPlacements.map((placement) => [placement.id, placement]),
  );
  const rosterByPlacement = new Map();
  for (const link of rosterPlan.links) {
    const entry = rosterByPlacement.get(link.placementId) ?? {
      existing: new Set(
        (rosterById.get(link.placementId)?.instructors ?? []).map(
          (instructor) => instructor.id,
        ),
      ),
      wanted: new Set(),
    };
    entry.wanted.add(link.userId);
    rosterByPlacement.set(link.placementId, entry);
  }
  for (const [placementId, entry] of rosterByPlacement) {
    const additions = [...entry.wanted].filter((userId) => !entry.existing.has(userId));
    stats.rosterLinksUnchanged += entry.wanted.size - additions.length;
    if (additions.length === 0) {
      stats.rostersUnchanged += 1;
      continue;
    }
    await tx.programCourse.update({
      where: { id: placementId },
      data: { instructors: { connect: additions.map((id) => ({ id })) } },
    });
    stats.rosterLinksAdded += additions.length;
    stats.rostersUpdated += 1;
  }

  // Capture after the roster writes so history sees the final instructor list.
  // SIAS names are included even without an app account. The live roster links users.
  if (!scoped && placementPlan.placements.length > 0) {
    stats.snapshotsCaptured = await captureCourseLoadSnapshots(tx, {
      term,
      placements: placementPlan.placements,
      fullSnapshot,
      replacedPlacements: electivePlan.replacedPlacements,
      siasInstructorsByPlacement: new Map(
        rosterPlan.instructorsByPlacement.map(
          ({ placementId, instructors }) => [placementId, instructors],
        ),
      ),
      capturedAt: syncedAt,
    });
  }

  await tx.auditLog.create({
    data: {
      action: "SIAS_RPA_SYNC",
      entityType: "sias_sync",
      entityId: term.periodCode,
      ...(actorId ? { actorId } : {}),
      metadata: {
        mode: "apply",
        scope: scoped ? "instructor" : "department",
        instructorCode: scoped ? codes[0] : null,
        fullSnapshot,
        overwriteManualCourses: Boolean(overwriteManualCourses),
        ...stats,
        failedInstructorCodes: failures.map((failure) => failure.code),
        ambiguousCourses: coursePlan.ambiguousCourses,
        placementSkipped: placementPlan.skipped,
        classComponentConflicts: classComponentPlan.conflicts,
        unmatchedInstructors: rosterPlan.unmatchedInstructors,
      },
    },
  });

  return { placementPlan, classComponentPlan, rosterPlan, duplicateCourses };
}

module.exports = { writeRpaSync };
