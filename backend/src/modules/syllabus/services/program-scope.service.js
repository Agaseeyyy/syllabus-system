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
 * The set of programs a reviewer is responsible for is derived from the
 * curriculum placements they instruct: the same `CurriculumCourse.instructors`
 * relation that already gates instructor access. Assigning instructors to a
 * placement (self-serve, via the courses page) therefore both grants syllabus
 * access and defines the reviewer's program scope, with no admin bookkeeping.
 *
 * Teaching roles are never restricted to one program: a PC or instructor can
 * be placed in several programs at once, and the scope is the union.
 *
 * Empty scope (a reviewer with no placements yet, e.g. a freshly promoted PC)
 * degrades to "all programs" plus an `unscoped` flag, so a new reviewer never
 * stares at an empty queue. Scope tightens the moment they take a placement.
 */

async function getUserProgramScope(user) {
  if (!user) return { type: "all", programIds: new Set(), unscoped: false };

  // Administrators see everything; instructors are never program-scoped
  // (their access is already placement-based).
  if (user.role === ROLES.ADMIN || user.role === ROLES.INSTRUCTOR) {
    return { type: "all", programIds: new Set(), unscoped: false };
  }

  // PC and Dean Staff are scoped to the programs they instruct.
  if (user.role === ROLES.PC || user.role === ROLES.STAFF) {
    const placements = await prisma.curriculumCourse.findMany({
      where: { instructors: { some: { id: user.id } } },
      select: { curriculum: { select: { programId: true } } },
      distinct: ["curriculumId"],
    });

    const programIds = new Set(
      placements
        .map((p) => p.curriculum?.programId)
        .filter((programId) => typeof programId === "string"),
    );

    if (programIds.size === 0) {
      return { type: "all", programIds: new Set(), unscoped: true };
    }

    return { type: "programs", programIds, unscoped: false };
  }

  return { type: "all", programIds: new Set(), unscoped: false };
}

/**
 * A Prisma `where` fragment that restricts a syllabus query to the scope.
 * Returns `null` when the scope is unbounded, so callers can skip the join.
 */
function syllabusProgramScopeFilter(scope) {
  if (!scope || scope.type === "all") return null;
  if (scope.programIds.size === 0) return null;
  return { curriculum: { programId: { in: [...scope.programIds] } } };
}

/**
 * Same restriction expressed against `Program` queries, so facet option lists
 * (repository programs, queue filter options) stay consistent with the rows.
 */
function programScopeFilter(scope) {
  if (!scope || scope.type === "all") return null;
  if (scope.programIds.size === 0) return null;
  return { id: { in: [...scope.programIds] } };
}

module.exports = {
  getUserProgramScope,
  syllabusProgramScopeFilter,
  programScopeFilter,
};
