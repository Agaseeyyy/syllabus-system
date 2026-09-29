const { prisma } = require("../../../shared/lib/db");
const programScopeService = require("../../../shared/lib/program-scope");

const NOT_ARCHIVED = { OR: [{ archived: null }, { archived: false }] };

const QUEUE_SELECT = {
  id: true,
  status: true,
  updatedAt: true,
  courses: {
    select: {
      courseCode: true,
      title: true,
    },
  },
  curriculum: {
    select: { program: { select: { name: true } } },
  },
  instructors: {
    select: { id: true, name: true, image: true },
    take: 1,
  },
};

function buildTextFilter(query) {
  return {
    OR: [
      { courses: { courseCode: { contains: query, mode: "insensitive" } } },
      { courses: { title: { contains: query, mode: "insensitive" } } },
      { instructors: { some: { name: { contains: query, mode: "insensitive" } } } },
    ],
  };
}

function mapReviewItem(syllabus) {
  return {
    id: syllabus.id,
    status: syllabus.status,
    updatedAt: syllabus.updatedAt.toISOString(),
    courseCode: syllabus.courses?.courseCode ?? "",
    courseTitle: syllabus.courses?.title ?? "",
    facultyName: syllabus.instructors[0]?.name ?? "Unknown Faculty",
    facultyImage: syllabus.instructors[0]?.image ?? null,
    program: syllabus.curriculum?.program?.name ?? "",
  };
}

// Statuses per review-queue tab. PENDING = awaiting chair action (default);
// REVISION = instructor actively revising (the "revision needed" option);
// APPROVED = completed. "all" shows every queue-eligible status.
const REVIEW_STATUS_SETS = {
  pending: ["PENDING"],
  revision: ["REVISION"],
  approved: ["APPROVED"],
  all: ["PENDING", "REVISION", "APPROVED"],
};

async function getReviewQueue({
  status = "pending",
  page = 1,
  pageSize = 10,
  query,
  faculty,
  program,
  sort = "desc",
  actor = null,
} = {}) {
  const statusSet = REVIEW_STATUS_SETS[status] ?? REVIEW_STATUS_SETS.pending;

  const scope = await programScopeService.getUserProgramScope(actor);
  // null only when the scope is unbounded (admin, instructor or dean staff);
  // a PC with no assigned program gets a strict filter that matches nothing.
  const scopeFilter = programScopeService.syllabusProgramScopeFilter(scope);

  // Program names the viewer is entitled to. The toolbar select only offers
  // these, so an out-of-scope request (stale URL, hand-edited query) is
  // dropped rather than silently returning an empty page.
  const allowedPrograms = scopeFilter
    ? await prisma.program.findMany({
        where: { id: { in: [...scope.programIds] } },
        select: { name: true },
        orderBy: { name: "asc" },
      })
    : [];
  const scopeProgramNames = allowedPrograms.map((p) => p.name);
  const requestedProgram =
    program && scopeProgramNames.includes(program) ? program : undefined;
  const programFilter = requestedProgram
    ? { curriculum: { program: { name: requestedProgram } } }
    : null;

  const where = {
    AND: [
      { status: { in: statusSet } },
      NOT_ARCHIVED,
      ...(scopeFilter ? [scopeFilter] : []),
      ...(programFilter ? [programFilter] : []),
      ...(query ? [buildTextFilter(query)] : []),
      ...(faculty
        ? [{ instructors: { some: { name: { equals: faculty, mode: "insensitive" } } } }]
        : []),
    ],
  };

  const [rows, total, statusCounts] = await Promise.all([
    prisma.syllabus.findMany({
      where,
      select: QUEUE_SELECT,
      orderBy: { updatedAt: sort === "asc" ? "asc" : "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.syllabus.count({ where }),
    // Tab counts + stat cards: computed under the text/faculty filter but
    // across all statuses, so switching tabs keeps the filter context.
    prisma.syllabus.groupBy({
      by: ["status"],
      where: {
        AND: [
          { status: { in: ["PENDING", "REVISION", "APPROVED", "DRAFT"] } },
          NOT_ARCHIVED,
          ...(scopeFilter ? [scopeFilter] : []),
          ...(programFilter ? [programFilter] : []),
          ...(query ? [buildTextFilter(query)] : []),
          ...(faculty
            ? [{ instructors: { some: { name: { equals: faculty, mode: "insensitive" } } } }]
            : []),
        ],
      },
      _count: { _all: true },
    }),
  ]);

  const counts = Object.fromEntries(
    statusCounts.map((entry) => [entry.status, entry._count._all]),
  );

  return {
    items: rows.map(mapReviewItem),
    total,
    page,
    pageSize,
    counts: {
      pending: counts.PENDING ?? 0,
      revision: counts.REVISION ?? 0,
      approved: counts.APPROVED ?? 0,
      draft: counts.DRAFT ?? 0,
    },
    scope: {
      type: scope.type,
      unscoped: scope.unscoped,
      programNames: scopeProgramNames,
    },
  };
}

// "Next" navigation for the review workspace: the next syllabus awaiting
// review (excluding the one currently open), without loading the full queue.
async function getReviewQueueNext(nextOf, actor = null) {
  const scope = await programScopeService.getUserProgramScope(actor);
  const scopeFilter = programScopeService.syllabusProgramScopeFilter(scope);

  const next = await prisma.syllabus.findFirst({
    where: {
      AND: [
        { status: { in: REVIEW_STATUS_SETS.pending } },
        NOT_ARCHIVED,
        ...(scopeFilter ? [scopeFilter] : []),
        { id: { not: nextOf } },
      ],
    },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    select: { id: true },
  });
  return next?.id ?? null;
}

module.exports = { getReviewQueue, getReviewQueueNext };
