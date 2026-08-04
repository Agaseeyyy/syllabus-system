const { calculateContentCompletion } = require("./utils/completion");
const { listUsers } = require("../users/users.service");
const { prisma } = require("../../config/db");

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

  const [pendingWatermarking, readyForRelease, releasedThisWeek, syllabusRows] =
    await Promise.all([
      prisma.syllabus.count({
        where: {
          status: "APPROVED",
          finalizedAt: null,
          releasedAt: null,
          ...notArchived,
        },
      }),
      prisma.syllabus.count({
        where: {
          status: "APPROVED",
          finalizedAt: { not: null },
          releasedAt: null,
          ...notArchived,
        },
      }),
      prisma.syllabus.count({
        where: {
          releasedAt: { gte: weekAgo },
          ...notArchived,
        },
      }),
      prisma.syllabus.findMany({
        where: {
          status: "APPROVED",
          releasedAt: null,
          ...notArchived,
        },
        select: {
          id: true,
          updatedAt: true,
          finalizedAt: true,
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
      const finalized = syllabus.finalizedAt !== null;

      return {
        id: syllabus.id,
        courseCode: syllabus.courses.courseCode,
        courseTitle: syllabus.courses.title,
        facultyName: syllabus.instructors[0]?.name ?? "Unknown Faculty",
        facultyInitials: getFacultyInitials(syllabus.instructors[0]?.name),
        program: syllabus.curriculum?.program?.name ?? "",
        approvalDate,
        finalizationStatus: finalized ? "In Review" : "Awaiting Format",
        dashboardStatus: finalized ? "Processing" : "PC Approved",
        dashboardActions: finalized
          ? ["preview"]
          : ["format", "watermark", "preview"],
        queueActions: finalized
          ? ["preview"]
          : ["format", "watermark", "preview"],
      };
    })
    .sort((a, b) => b.approvalDate - a.approvalDate)
    .map((item) => ({
      ...item,
      approvalDate: formatApprovalDate(item.approvalDate),
    }));

  return {
    counts: {
      pendingWatermarking,
      readyForRelease,
      releasedThisWeek,
      inFinalizationQueue: pendingWatermarking,
    },
    items,
  };
}

module.exports = {
  instructorDashboard,
  programChairDashboard,
  deanStaffDashboard,
};
