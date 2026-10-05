// Sort keys the curriculum catalog may request. `program` and `coursesMapped`
// sort through a relation, so each key builds its own Prisma orderBy instead of
// naming a column. An unknown key falls back to the default order, so nothing a
// client invents reaches Prisma.
const SORT_BUILDERS = {
  name: (direction) => ({ name: direction }),
  program: (direction) => ({ program: { name: direction } }),
  coursesMapped: (direction) => ({ courses: { _count: direction } }),
};

const DEFAULT_ORDER_BY = { createdAt: "desc" };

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
 * scope object: both write `programId`, and the scope entry is what keeps a
 * reviewer inside their own program.
 */
function buildCurriculumFilters({ q, programId, status }) {
  const filters = [];
  const search = String(q ?? "").trim();

  if (search) {
    filters.push({ name: { contains: search, mode: "insensitive" } });
  }
  if (programId) {
    filters.push({ programId });
  }
  // The catalog's "Pending" chip. An invented value is dropped rather than
  // passed to Prisma, same rule as the sort keys above.
  if (status === "PENDING" || status === "APPROVED") {
    filters.push({ status });
  }

  return filters;
}

module.exports = {
  parseSort,
  clampPage,
  buildCurriculumFilters,
};
