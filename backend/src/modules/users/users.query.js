const { ROLES } = require("../../shared/constants/roles");

// Roles that can teach; faculty lists load them all with assignment-based
// stats. Administrators teach part-time too, and a Program Chair or dean staff
// reviewing their program needs to see that load, so an admin row belongs in the
// roster beside its teachers.
const TEACHING_ROLES = [ROLES.INSTRUCTOR, ROLES.PC, ROLES.ADMIN];

// Only these roles get an admin-assigned program, so one with none is
// "needs assignment".
const REVIEWER_ROLES = [ROLES.PC, ROLES.STAFF];

// `program` sorts on `User.programId`, the code the admin table shows. The
// relation form cannot express null placement, but the scalar FK can, so
// reviewers with no program sort above every assigned one.
const SORT_COLUMNS = { name: "name", email: "email", role: "role", program: "programId" };

const NULLS_FIRST = "first";
const NULLS_LAST = "last";

const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  image: true,
  role: true,
  programId: true,
};

/** Splits ?sort= into `{ column, direction, isProgramSort }`, or null when the
 *  client sent nothing usable. Unknown fields never reach Prisma. */
function parseSort(sort) {
  const raw = String(sort ?? "").trim();
  if (!raw) return null;
  const [field, direction] = raw.split(":");
  const column = SORT_COLUMNS[field];
  if (!column) return null;
  const dir = direction === "desc" ? "desc" : "asc";
  return { column, direction: dir, isProgramSort: column === "programId" };
}

/** Prisma orderBy for the requested sort. The default and every tiebreaker
 *  keep users with no program on top. */
function buildOrderBy(parsed) {
  const programSort = { programId: { sort: "asc", nulls: NULLS_FIRST } };
  if (!parsed) return [programSort, { name: "asc" }];
  const { column, direction, isProgramSort } = parsed;
  const primary = isProgramSort
    ? { programId: { sort: direction, nulls: direction === "asc" ? NULLS_FIRST : NULLS_LAST } }
    : { [column]: direction };
  return isProgramSort ? [primary, { name: "asc" }] : [primary, programSort, { name: "asc" }];
}

/** Prisma where for the admin "needs assignment" view: reviewers with no
 *  program. Prisma rejects this OR in orderBy, so it is a filter, not a sort. */
function buildNeedsAssignmentWhere() {
  return { OR: [{ role: { in: REVIEWER_ROLES }, programId: null }] };
}

module.exports = {
  TEACHING_ROLES,
  REVIEWER_ROLES,
  USER_SELECT,
  parseSort,
  buildOrderBy,
  buildNeedsAssignmentWhere,
};
