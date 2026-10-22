const {
  SyllabusStatus,
} = require("../../shared/lib/db/generated/prisma");
const { normalizeSemester } = require("../../shared/utils/academic-term");

const NOT_ARCHIVED = { OR: [{ archived: null }, { archived: false }] };

const SEMESTER_ORDER = ["1st Semester", "2nd Semester", "Midterm", "Summer"];

const SEMESTER_ALIASES = {
  "1st Semester": ["1st Semester", "1st"],
  "2nd Semester": ["2nd Semester", "2nd"],
};

const SORT_FIELDS = new Set([
  "courseCode",
  "courseTitle",
  "semester",
  "lastModified",
]);

const SYLLABUS_SELECT = {
  id: true,
  creatorId: true,
  status: true,
  updatedAt: true,
  archived: true,
  academicYear: true,
  semester: true,
  yearLevel: true,
  selectedProgramOutcomes: true,
  courses: {
    select: {
      id: true,
      courseCode: true,
      title: true,
      units: true,
    },
  },
  curriculum: {
    select: {
      id: true,
      name: true,
      program: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  },
  instructors: {
    select: {
      id: true,
      name: true,
      image: true,
    },
  },
};

/**
 * "Mine" follows the list page's definition: created by the viewer or assigned
 * as an instructor. An unauthenticated caller never gets a mine scope.
 */
function buildScopeFilter(actor, scope) {
  if (scope !== "mine" || !actor?.id) return null;
  return {
    OR: [
      { creatorId: actor.id },
      { instructors: { some: { id: actor.id } } },
    ],
  };
}

/** Sorts are allow-listed so a hand-edited URL cannot reach arbitrary columns. */
function parseOrderBy(sort) {
  const [field, direction] = String(sort ?? "")
    .trim()
    .split(":");
  const dir = direction === "desc" ? "desc" : "asc";

  if (!SORT_FIELDS.has(field)) {
    return [{ updatedAt: "desc" }, { id: "asc" }];
  }

  const primary =
    field === "courseCode"
      ? { courses: { courseCode: dir } }
      : field === "courseTitle"
        ? { courses: { title: dir } }
        : field === "semester"
          ? { semester: dir }
          : { updatedAt: dir };

  return [primary, { id: "asc" }];
}

/** `{ page, pageSize }` from the query into a safe `{ page, pageSize, skip }`. */
function clampPage({ page, pageSize }) {
  const size = Math.max(1, Math.min(100, parseInt(pageSize, 10) || 10));
  const current = Math.max(1, parseInt(page, 10) || 1);
  return { page: current, pageSize: size, skip: (current - 1) * size };
}

function expandSemester(value) {
  const normalized = normalizeSemester(value);
  return SEMESTER_ALIASES[normalized] ?? [normalized];
}

function buildSyllabusFilters({
  q,
  status,
  academicYear,
  semester,
  courseId,
  curriculumId,
}) {
  const filters = [];
  const search = String(q ?? "").trim();

  if (search) {
    filters.push({
      OR: [
        { courses: { courseCode: { contains: search, mode: "insensitive" } } },
        { courses: { title: { contains: search, mode: "insensitive" } } },
      ],
    });
  }
  if (courseId) filters.push({ courseId });
  if (curriculumId) filters.push({ curriculumId });
  if (academicYear && academicYear !== "all") {
    filters.push({ academicYear });
  }
  if (semester && semester !== "all") {
    filters.push({ semester: { in: expandSemester(semester) } });
  }
  if (status && status !== "all" && SyllabusStatus[status]) {
    filters.push({ status });
  }

  return filters;
}

function sortSemesters(values) {
  return Array.from(
    new Set(values.filter(Boolean).map((value) => normalizeSemester(value))),
  ).sort((a, b) => {
    const aIndex = SEMESTER_ORDER.indexOf(a);
    const bIndex = SEMESTER_ORDER.indexOf(b);
    if (aIndex === -1 && bIndex === -1) return a.localeCompare(b);
    if (aIndex === -1) return 1;
    if (bIndex === -1) return -1;
    return aIndex - bIndex;
  });
}

function mapSyllabus(item) {
  return {
    id: item.id,
    creatorId: item.creatorId,
    status: item.status,
    updatedAt: item.updatedAt,
    archived: item.archived,
    academicYear: item.academicYear,
    semester: item.semester,
    yearLevel: item.yearLevel,
    courses: {
      id: item.courses.id,
      courseCode: item.courses.courseCode,
      title: item.courses.title,
      units: item.courses.units,
    },
    programs: item.curriculum?.program ? [item.curriculum.program] : [],
    curriculum: item.curriculum,
    instructors: item.instructors,
  };
}

module.exports = {
  NOT_ARCHIVED,
  SYLLABUS_SELECT,
  buildSyllabusFilters,
  buildScopeFilter,
  clampPage,
  mapSyllabus,
  parseOrderBy,
  sortSemesters,
};
