"use strict";

const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");
const {
  getUserProgramScope,
  placementScopeFilter,
} = require("../../shared/lib/program-scope");

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

function clampPage(query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number.parseInt(query.pageSize, 10) || DEFAULT_PAGE_SIZE),
  );
  return { page, pageSize };
}

function text(value) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

/**
 * Historical course loads are a read-only mirror of the plan captured after a
 * SIAS sync. A chair sees only their program; admin and dean staff see all.
 */
async function listCourseLoadHistory(actor, query = {}) {
  const academicYear = text(query.academicYear);
  const semester = text(query.semester);
  const programId = text(query.programId);
  const q = text(query.q);

  if ((academicYear && !semester) || (!academicYear && semester)) {
    throw new AppError(
      "academicYear and semester must be provided together.",
      400,
    );
  }

  const scope = placementScopeFilter(await getUserProgramScope(actor));
  const { page, pageSize } = clampPage(query);

  const periodGroups = await prisma.courseLoadSnapshot.groupBy({
    by: ["academicYear", "semester", "periodCode"],
    where: scope ?? undefined,
    orderBy: [{ academicYear: "desc" }, { periodCode: "desc" }],
    _count: { _all: true },
    _max: { capturedAt: true },
  });
  const periods = periodGroups.map((group) => ({
    periodCode: group.periodCode,
    academicYear: group.academicYear,
    semester: group.semester,
    courseCount: group._count._all,
    capturedAt: group._max.capturedAt,
  }));

  const requestedPeriod =
    academicYear && semester
      ? (periods.find(
          (period) =>
            period.academicYear === academicYear &&
            period.semester === semester,
        ) ?? {
          periodCode: null,
          academicYear,
          semester,
          courseCount: 0,
          capturedAt: null,
        })
      : (periods[0] ?? null);

  const conditions = [
    scope,
    requestedPeriod?.periodCode
      ? { periodCode: requestedPeriod.periodCode }
      : { id: "0" },
    programId ? { programId } : null,
    q
      ? {
          OR: [
            { courseCode: { contains: q, mode: "insensitive" } },
            { courseTitle: { contains: q, mode: "insensitive" } },
            { programName: { contains: q, mode: "insensitive" } },
            {
              instructors: {
                some: { name: { contains: q, mode: "insensitive" } },
              },
            },
          ],
        }
      : null,
  ].filter(Boolean);
  const where = conditions.length ? { AND: conditions } : {};

  const [total, rows] = await Promise.all([
    prisma.courseLoadSnapshot.count({ where }),
    prisma.courseLoadSnapshot.findMany({
      where,
      orderBy: [{ programName: "asc" }, { courseCode: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        periodCode: true,
        academicYear: true,
        semester: true,
        programId: true,
        programName: true,
        courseId: true,
        courseCode: true,
        courseTitle: true,
        yearLevel: true,
        capturedAt: true,
        instructors: {
          select: { id: true, userId: true, name: true, siasCode: true },
          orderBy: { name: "asc" },
        },
      },
    }),
  ]);

  return { periods, selectedPeriod: requestedPeriod, rows, total, page, pageSize };
}

module.exports = { listCourseLoadHistory };
