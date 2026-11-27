// Sort keys the program-plan catalog may request. `coursesMapped` sorts through
// the placement relation, so it builds its own Prisma orderBy instead of naming
// a column. An unknown key falls back to the default order.
const SORT_BUILDERS = {
  name: (direction) => ({ name: direction }),
  coursesMapped: (direction) => ({ programCourses: { _count: direction } }),
};

const DEFAULT_ORDER_BY = { name: "asc" };

/** Splits ?sort= into a Prisma orderBy, or the default when the key is unknown. */
function parseSort(sort) {
  const raw = String(sort ?? "").trim();
  if (!raw) return DEFAULT_ORDER_BY;
  const [field, direction] = raw.split(":");
  const build = SORT_BUILDERS[field];
  if (!build) return DEFAULT_ORDER_BY;
  return build(direction === "desc" ? "desc" : "asc");
}

/** `{ page, pageSize }` from the query into a safe `{ skip, limit }`. */
function clampPage({ page, pageSize }) {
  const limit = Math.max(1, Math.min(100, parseInt(pageSize, 10) || 10));
  const skip = (Math.max(1, parseInt(page, 10) || 1) - 1) * limit;
  return { skip, limit };
}

/**
 * User search terms as an `AND` array. They cannot be merged into the program
 * scope object: both write `id`, and the scope entry is what keeps a reviewer
 * inside their own program.
 */
function buildProgramPlanFilters({ q, programId }) {
  const filters = [];
  const search = String(q ?? "").trim();

  if (search) {
    filters.push({ name: { contains: search, mode: "insensitive" } });
  }
  if (programId) {
    filters.push({ id: programId });
  }

  return filters;
}

module.exports = {
  parseSort,
  clampPage,
  buildProgramPlanFilters,
};
