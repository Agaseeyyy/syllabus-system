// Sort keys the course catalog may request. An unknown key is dropped rather
// than passed to Prisma, so a client cannot sort by a column it should not see.
const SORT_COLUMNS = { courseCode: "courseCode", title: "title", units: "units" };

const DEFAULT_ORDER_BY = { courseCode: "asc" };

/** Splits ?sort= into `{ column, direction }`, or null when unusable. */
function parseSort(sort) {
  const raw = String(sort ?? "").trim();
  if (!raw) return null;
  const [field, direction] = raw.split(":");
  const column = SORT_COLUMNS[field];
  if (!column) return null;
  return { column, direction: direction === "desc" ? "desc" : "asc" };
}

/** `{ page, pageSize }` from the query into a safe `{ skip, limit }`. */
function clampPage({ page, pageSize }) {
  const limit = Math.max(1, Math.min(100, parseInt(pageSize, 10) || 10));
  const skip = (Math.max(1, parseInt(page, 10) || 1) - 1) * limit;
  return { skip, limit };
}

/**
 * User search terms as an `AND` array, never merged into the program-scope
 * `where`. Merging would change that object, and the nested placement filter
 * that keeps another program's roster out of the rows depends on it staying
 * exactly as `scopedCourseRead` builds it.
 *
 * `instructorId` is the "my courses" filter. It stays inside `curriculum.some`
 * so a course seated in several programs is still de-scoped by the sibling
 * placement filter rather than leaking its other rosters.
 */
function buildCourseFilters({ q, curriculumId, instructorId, status }) {
  const filters = [];
  const search = String(q ?? "").trim();

  if (search) {
    filters.push({
      OR: [
        { courseCode: { contains: search, mode: "insensitive" } },
        { title: { contains: search, mode: "insensitive" } },
      ],
    });
  }
  if (curriculumId) {
    filters.push({ curriculum: { some: { curriculumId } } });
  }
  if (instructorId) {
    filters.push({
      curriculum: { some: { instructors: { some: { id: instructorId } } } },
    });
  }
  // The catalog's "Pending" chip. An invented value is dropped rather than
  // passed to Prisma, same rule as the sort keys above.
  if (status === "PENDING" || status === "APPROVED") {
    filters.push({ status });
  }

  return filters;
}

module.exports = {
  DEFAULT_ORDER_BY,
  parseSort,
  clampPage,
  buildCourseFilters,
};
