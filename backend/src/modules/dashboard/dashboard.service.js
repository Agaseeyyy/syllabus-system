const { calculateContentCompletion } = require("./utils/completion");
const { listUsers } = require("../users");
const { prisma } = require("../../shared/lib/db");
const programScopeService = require("../../shared/lib/program-scope");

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

// Program chairs and dean staff are scoped to their admin-assigned program
// (User.programId). An unassigned reviewer has a strict empty scope and sees
// nothing until an administrator assigns their program.
async function programChairDashboard(actor = null) {
  const scope = await programScopeService.getUserProgramScope(actor);
  const scopeFilter = programScopeService.syllabusProgramScopeFilter(scope);

  const [faculty, recentRevisions, programs] = await Promise.all([
    // listUsers now narrows the stats to the viewer's program itself, so the
    // dashboard only has to drop out-of-scope instructors.
    listUsers("INSTRUCTOR", { actor }),
    prisma.syllabus.findMany({
      where: {
        AND: [
          { OR: [{ archived: null }, { archived: false }] },
          ...(scopeFilter ? [scopeFilter] : []),
        ],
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
    prisma.program.findMany({
      where: programScopeService.programScopeFilter(scope) ?? {},
      select: { name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  // Narrow the faculty list to instructors with a placement in scope.
  const scopedFaculty =
    scopeFilter === null
      ? faculty
      : await filterFacultyByPrograms(faculty, scope.programIds);

  return {
    faculty: scopedFaculty,
    recentRevisions: recentRevisions.map((syllabus) => ({
      id: syllabus.id,
      status: syllabus.status,
      courseCode: syllabus.courses.courseCode,
      courseTitle: syllabus.courses.title,
      facultyName: syllabus.instructors[0]?.name ?? "Unknown Faculty",
      updatedAt: syllabus.updatedAt.toISOString(),
    })),
    scope: {
      type: scope.type,
      unscoped: scope.unscoped,
      programNames: programs.map((p) => p.name),
    },
  };
}

// Keeps the faculty list aligned with the program scope: an instructor is
// listed when they have any curriculum placement in a scoped program.
async function filterFacultyByPrograms(faculty, programIds) {
  if (!programIds || programIds.size === 0) return [];
  const rows = await prisma.user.findMany({
    where: {
      role: "INSTRUCTOR",
      curriculumCourseAssignments: {
        some: {
          curriculum: { programId: { in: [...programIds] } },
        },
      },
    },
    select: { id: true },
  });
  const inScope = new Set(rows.map((r) => r.id));
  return faculty.filter((user) => inScope.has(user.id));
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

async function deanStaffDashboard(actor = null) {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const notArchived = { OR: [{ archived: null }, { archived: false }] };
  const scope = await programScopeService.getUserProgramScope(actor);
  const scopeFilter = programScopeService.syllabusProgramScopeFilter(scope);
  const scoped = scopeFilter ? { AND: [scopeFilter] } : {};
  // Rejections are counted from the activity-log table, so the viewer's
  // program scope and the archived rule must be applied through the log's
  // syllabus relation — otherwise this tile leaks every program's returns.
  const rejectedLogScope = scopeFilter
    ? { syllabus: { AND: [notArchived, scopeFilter] } }
    : { syllabus: notArchived };

  const scopePrograms = scopeFilter
    ? await prisma.program.findMany({
        where: { id: { in: [...scope.programIds] } },
        select: { name: true },
        orderBy: { name: "asc" },
      })
    : [];

  const [pendingCheck, checkedThisWeek, returnedThisWeek, syllabusRows] =
    await Promise.all([
      prisma.syllabus.count({
        where: {
          status: "APPROVED",
          checkedAt: null,
          ...notArchived,
          ...scoped,
        },
      }),
      prisma.syllabus.count({
        where: {
          checkedAt: { gte: weekAgo },
          ...notArchived,
          ...scoped,
        },
      }),
      prisma.activityLogs.groupBy({
        by: ["syllabusId"],
        where: {
          action: "REJECTED",
          createdAt: { gte: weekAgo },
          ...rejectedLogScope,
        },
      }),
      // Include already-checked items so completed syllabi stay visible in the
      // print queue (checkStatus distinguishes them); counts above exclude them.
      prisma.syllabus.findMany({
        where: {
          status: "APPROVED",
          ...notArchived,
          ...scoped,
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
    scope: {
      type: scope.type,
      unscoped: scope.unscoped,
      programNames: scopePrograms.map((p) => p.name),
    },
  };
}

// DB-side paginated print queue for the dean-staff queue page. Mirrors the
// deanStaffDashboard item shape but only loads one page of rows at a time.
// The `status` filter mirrors the review-queue tabs: "pending" shows only
// awaiting-check rows, "checked" only checked ones, "all" both.
// Sorting note: approvalDate lives on the APPROVED activity log (not a
// column), so rows are ordered by updatedAt desc — for awaiting-check items
// that equals the approval time; checked items re-sort by their check time.
const QUEUE_STATUS_FILTERS = ['pending', 'checked', 'all'];

function checkStatusFilter(status) {
  if (status === 'checked') return { checkedAt: { not: null } };
  if (status === 'all') return {};
  return { checkedAt: null };
}

async function deanStaffQueuePage(
  { page = 1, pageSize = 5, query, faculty, program, status } = {},
  actor = null,
) {
  const statusFilter = QUEUE_STATUS_FILTERS.includes(status) ? status : 'pending';
  const notArchived = { OR: [{ archived: null }, { archived: false }] };
  const scope = await programScopeService.getUserProgramScope(actor);
  const scopeFilter = programScopeService.syllabusProgramScopeFilter(scope);

  // An explicit ?program= request is only honored when it sits inside the
  // viewer's scope; otherwise the scope wins and the request is ignored.
  const allowedPrograms = scopeFilter
    ? await prisma.program.findMany({
        where: { id: { in: [...scope.programIds] } },
        select: { name: true },
        orderBy: { name: "asc" },
      })
    : [];
  const scopeProgramNames = allowedPrograms.map((p) => p.name);
  let requestedProgram = program;
  if (requestedProgram && !scopeProgramNames.includes(requestedProgram)) {
    requestedProgram = undefined;
  }

  const where = {
    AND: [
      { status: "APPROVED" },
      notArchived,
      checkStatusFilter(statusFilter),
      ...(scopeFilter ? [scopeFilter] : []),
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
      ...(requestedProgram ? [{ curriculum: { program: { name: requestedProgram } } }] : []),
    ],
  };

  const baseCountWhere = {
    status: "APPROVED",
    ...notArchived,
    ...(scopeFilter ? { AND: [scopeFilter] } : {}),
  };

  const [syllabusRows, total, pendingCheck, checkedCount] = await Promise.all([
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
    // Global "awaiting check" count for the toolbar badge and sidebar counter,
    // not filter-scoped, but still restricted to the viewer's program scope.
    prisma.syllabus.count({
      where: { ...baseCountWhere, checkedAt: null },
    }),
    // Global "checked" count for the tab badge, same scope rules as above.
    prisma.syllabus.count({
      where: { ...baseCountWhere, checkedAt: { not: null } },
    }),
  ]);

  // Program filter options come from all approved syllabi so the select
  // stays stable while search narrows the visible rows. Scoped viewers only
  // ever see their own programs as options.
  const programRows = await prisma.program.findMany({
    where: {
      AND: [
        {
          curricula: {
            some: { syllabi: { some: { status: "APPROVED", ...notArchived } } },
          },
        },
        ...(programScopeService.programScopeFilter(scope)
          ? [programScopeService.programScopeFilter(scope)]
          : []),
      ],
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
    status: statusFilter,
    counts: { pendingCheck, checked: checkedCount },
    programs: programRows.map((program) => program.name),
    scope: {
      type: scope.type,
      unscoped: scope.unscoped,
      programNames: scopeProgramNames,
    },
  };
}

module.exports = {
  instructorDashboard,
  programChairDashboard,
  deanStaffDashboard,
  deanStaffQueuePage,
};
