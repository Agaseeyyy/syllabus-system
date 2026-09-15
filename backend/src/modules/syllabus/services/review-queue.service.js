const { prisma } = require("../../../shared/lib/db");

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
  sort = "desc",
} = {}) {
  const statusSet = REVIEW_STATUS_SETS[status] ?? REVIEW_STATUS_SETS.pending;

  const where = {
    AND: [
      { status: { in: statusSet } },
      NOT_ARCHIVED,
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
  };
}

// "Next" navigation for the review workspace: the next syllabus awaiting
// review (excluding the one currently open), without loading the full queue.
async function getReviewQueueNext(nextOf) {
  const next = await prisma.syllabus.findFirst({
    where: {
      AND: [
        { status: { in: REVIEW_STATUS_SETS.pending } },
        NOT_ARCHIVED,
        { id: { not: nextOf } },
      ],
    },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    select: { id: true },
  });
  return next?.id ?? null;
}

module.exports = { getReviewQueue, getReviewQueueNext };
