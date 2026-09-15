const { calculateContentCompletion } = require("./utils/completion");
const { listUsers } = require("../users");
const { prisma } = require("../../shared/lib/db");

async function instructorDashboard({ userId }) {
  const recentSyllabus = await prisma.syllabus.findMany({
    select: {
      id: true,
      status: true,
      updatedAt: true,
      contents: true,
      courses: {
        select: {
          courseCode: true,
          title: true,
        },
      },
    },
    where: {
      updatedAt: {
        gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Last 30 days
      },
      courses: {
        curriculum: {
          some: {
            instructors: {
              some: {
                id: userId,
              },
            },
          },
        },
      },
      OR: [{ archived: null }, { archived: false }],
    },
    orderBy: {
      updatedAt: "desc",
    },
    take: 5,
    // skip: 5,
  });

  return recentSyllabus.map((item) => ({
    id: item.id,
    status: item.status,
    updatedAt: item.updatedAt.toISOString(),
    courseCode: item.courses.courseCode,
    title: item.courses.title,
    completionPercentage: calculateContentCompletion(item.contents),
  }));
}

async function programChairDashboard() {
  const [faculty, recentRevisions] = await Promise.all([
    listUsers("INSTRUCTOR"),
    prisma.syllabus.findMany({
      where: {
        OR: [{ archived: null }, { archived: false }],
      },
      select: {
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
          select: { name: true },
          take: 1,
        },
      },
      orderBy: {
        updatedAt: "desc",
      },
      take: 8,
    }),
  ]);

  return {
    faculty,
    recentRevisions: recentRevisions.map((syllabus) => ({
      id: syllabus.id,
      status: syllabus.status,
      courseCode: syllabus.courses.courseCode,
      courseTitle: syllabus.courses.title,
      facultyName: syllabus.instructors[0]?.name ?? "Unknown Faculty",
      updatedAt: syllabus.updatedAt.toISOString(),
    })),
  };
}

const FACULTY_TITLE_PREFIXES = new Set([
  "dr",
  "prof",
  "mr",
  "ms",
  "mrs",
  "engr",
  "arch",
]);

function getFacultyInitials(name) {
  const words = String(name ?? "")
    .replace(/\./g, "")
    .split(/\s+/)
    .filter(Boolean);
  const significant = words.filter(
    (word) => !FACULTY_TITLE_PREFIXES.has(word.toLowerCase()),
  );
  const base = significant.length > 0 ? significant : words;

  return base.map((word) => word[0]?.toUpperCase() ?? "").join("") || "?";
}

function formatApprovalDate(date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  }).format(date);
}

async function deanStaffDashboard() {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const notArchived = { OR: [{ archived: null }, { archived: false }] };

  const [pendingCheck, checkedThisWeek, returnedThisWeek, syllabusRows] =
    await Promise.all([
      prisma.syllabus.count({
        where: {
          status: "APPROVED",
          checkedAt: null,
          ...notArchived,
        },
      }),
      prisma.syllabus.count({
        where: {
          checkedAt: { gte: weekAgo },
          ...notArchived,
        },
      }),
      prisma.activityLogs.groupBy({
        by: ["syllabusId"],
        where: {
          action: "REJECTED",
          createdAt: { gte: weekAgo },
        },
      }),
      // Include already-checked items so completed syllabi stay visible in the
      // print queue (checkStatus distinguishes them); counts above exclude them.
      prisma.syllabus.findMany({
        where: {
          status: "APPROVED",
          ...notArchived,
        },
        select: {
          id: true,
          updatedAt: true,
          checkedAt: true,
          courses: {
            select: {
              courseCode: true,
              title: true,
            },
          },
          instructors: {
            select: { name: true, image: true },
            take: 1,
          },
          curriculum: {
            select: {
              program: {
                select: { name: true },
              },
            },
          },
          activityLogs: {
            select: {
              createdAt: true,
              action: true,
            },
            orderBy: {
              createdAt: "desc",
            },
          },
        },
      }),
    ]);

  const items = syllabusRows
    .map((syllabus) => {
      const approvalLog = syllabus.activityLogs.find(
        (log) => log.action === "APPROVED",
      );
      const approvalDate = approvalLog?.createdAt ?? syllabus.updatedAt;

      return {
        id: syllabus.id,
        courseCode: syllabus.courses.courseCode,
        courseTitle: syllabus.courses.title,
        facultyName: syllabus.instructors[0]?.name ?? "Unknown Faculty",
        facultyInitials: getFacultyInitials(syllabus.instructors[0]?.name),
        facultyImage: syllabus.instructors[0]?.image ?? null,
        program: syllabus.curriculum?.program?.name ?? "",
        approvalDate,
        checkStatus: syllabus.checkedAt ? "Checked" : "Awaiting Check",
        dashboardStatus: "PC Approved",
        dashboardActions: ["preview"],
        queueActions: ["preview"],
      };
    })
    .sort((a, b) => b.approvalDate - a.approvalDate)
    .map((item) => ({
      ...item,
      approvalDate: formatApprovalDate(item.approvalDate),
    }));

  return {
    counts: {
      pendingCheck,
      checkedThisWeek,
      returnedThisWeek: returnedThisWeek.length,
      inPrintQueue: pendingCheck,
    },
    items,
  };
}

// DB-side paginated print queue for the dean-staff queue page. Mirrors the
// deanStaffDashboard item shape but only loads one page of rows at a time.
// Sorting note: approvalDate lives on the APPROVED activity log (not a
// column), so rows are ordered by updatedAt desc — for awaiting-check items
// that equals the approval time; checked items re-sort by their check time.
async function deanStaffQueuePage({ page = 1, pageSize = 5, query, faculty, program } = {}) {
  const notArchived = { OR: [{ archived: null }, { archived: false }] };

  const where = {
    AND: [
      { status: "APPROVED" },
      notArchived,
      ...(query
        ? [
            {
              OR: [
                { courses: { courseCode: { contains: query, mode: "insensitive" } } },
                { courses: { title: { contains: query, mode: "insensitive" } } },
                { instructors: { some: { name: { contains: query, mode: "insensitive" } } } },
              ],
            },
          ]
        : []),
      // ?faculty= is an exact instructor-name filter (from ?faculty= links)
      ...(faculty
        ? [{ instructors: { some: { name: { equals: faculty, mode: "insensitive" } } } }]
        : []),
      ...(program ? [{ curriculum: { program: { name: program } } }] : []),
    ],
  };

  const [syllabusRows, total, pendingCheck] = await Promise.all([
    prisma.syllabus.findMany({
      where,
      select: {
        id: true,
        updatedAt: true,
        checkedAt: true,
        courses: {
          select: {
            courseCode: true,
            title: true,
          },
        },
        instructors: {
          select: { name: true, image: true },
          take: 1,
        },
        curriculum: {
          select: {
            program: {
              select: { name: true },
            },
          },
        },
        // Only the APPROVED log is needed for the displayed approval date.
        activityLogs: {
          where: { action: "APPROVED" },
          select: { createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.syllabus.count({ where }),
    // Global "awaiting check" count for the toolbar badge, not filter-scoped.
    prisma.syllabus.count({
      where: { status: "APPROVED", checkedAt: null, ...notArchived },
    }),
  ]);

  // Program filter options come from all approved syllabi so the select
  // stays stable while search narrows the visible rows.
  const programRows = await prisma.program.findMany({
    where: {
      curricula: {
        some: { syllabi: { some: { status: "APPROVED", ...notArchived } } },
      },
    },
    select: { name: true },
    orderBy: { name: "asc" },
  });

  const items = syllabusRows.map((syllabus) => {
    const approvalDate = syllabus.activityLogs[0]?.createdAt ?? syllabus.updatedAt;

    return {
      id: syllabus.id,
      courseCode: syllabus.courses.courseCode,
      courseTitle: syllabus.courses.title,
      facultyName: syllabus.instructors[0]?.name ?? "Unknown Faculty",
      facultyInitials: getFacultyInitials(syllabus.instructors[0]?.name),
      facultyImage: syllabus.instructors[0]?.image ?? null,
      program: syllabus.curriculum?.program?.name ?? "",
      approvalDate: formatApprovalDate(approvalDate),
      checkStatus: syllabus.checkedAt ? "Checked" : "Awaiting Check",
      dashboardStatus: "PC Approved",
      dashboardActions: ["preview"],
      queueActions: ["preview"],
    };
  });

  return {
    items,
    total,
    page,
    pageSize,
    counts: { pendingCheck },
    programs: programRows.map((program) => program.name),
  };
}

module.exports = {
  instructorDashboard,
  programChairDashboard,
  deanStaffDashboard,
  deanStaffQueuePage,
};
