const { prisma } = require("../../../shared/lib/db");
const { ROLES } = require("../../../shared/constants/roles");

/**
 * Program scope for syllabus visibility.
 *
 * Every syllabus row carries a required `curriculumId`, and every curriculum
 * belongs to exactly one program, so `syllabus -> curriculum -> program` is a
 * complete, always-present attribution chain. Nothing needs to be denormalized
 * onto the syllabus itself.
 *
 * The programs a reviewer is responsible for are admin-assigned through
 * `Program.chairId`. Program chairs and dean staff are each tied to the
 * program(s) they oversee, set from Admin -> Users. Assignments take effect
 * immediately; no re-login is required.
 *
 * Teaching roles are never restricted to one program: a reviewer can be
 * assigned to several programs at once, and the scope is the union.
 *
 * An empty assignment is strict, not permissive: a PC or dean staff with no
 * program sees nothing rather than everything. Admins assign their program
 * from Admin -> Users, and access follows immediately.
 */
async function getUserProgramScope(user) {
  if (!user) return { type: "all", programIds: new Set(), unscoped: true };

  // Administrators see everything; instructors are never program-scoped
  // (their access is already placement-based).
  if (user.role === ROLES.ADMIN || user.role === ROLES.INSTRUCTOR) {
    return { type: "all", programIds: new Set(), unscoped: false };
  }

  // PC and Dean Staff are scoped to their assigned programs (Program.chairId).
  if (user.role === ROLES.PC || user.role === ROLES.STAFF) {
    const programs = await prisma.program.findMany({
      where: { chairId: user.id },
      select: { id: true },
    });

    const programIds = new Set(programs.map((p) => p.id));

    if (programIds.size === 0) {
      // Strict: no assignment means no syllabi, not everything.
      return { type: "programs", programIds, unscoped: true };
    }

    return { type: "programs", programIds, unscoped: false };
  }

  return { type: "all", programIds: new Set(), unscoped: true };
}

/**
 * A Prisma `where` fragment that restricts a syllabus query to the scope.
 * Returns `null` only when the scope is unbounded (admin / instructor), so
 * callers can skip the join. An empty `programs` scope still returns a
 * fragment, which matches zero rows.
 */
function syllabusProgramScopeFilter(scope) {
  if (!scope || scope.type === "all") return null;
  if (scope.programIds.size === 0) return { id: "0" }; // matches nothing
  return { curriculum: { programId: { in: [...scope.programIds] } } };
}

/**
 * Same restriction expressed against `Program` queries, so facet option lists
 * (repository programs, queue filter options) stay consistent with the rows.
 */
function programScopeFilter(scope) {
  if (!scope || scope.type === "all") return null;
  if (scope.programIds.size === 0) return { id: "0" }; // matches nothing
  return { id: { in: [...scope.programIds] } };
}

module.exports = {
  getUserProgramScope,
  syllabusProgramScopeFilter,
  programScopeFilter,
};
