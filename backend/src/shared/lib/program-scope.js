const { prisma } = require("./db");
const { AppError } = require("../utils/AppError");
const { ROLES } = require("../constants/roles");

// Program scope for reviewer lists and writes. A Program Chair has the one
// program on User.programId, which an admin sets. No program means no access.
async function getUserProgramScope(user) {
  if (!user) return { type: "all", programIds: new Set(), unscoped: true };

  // Admins, instructors and dean staff work across every program, so they are
  // unscoped. An instructor's reach is already limited by their placement.
  if (
    user.role === ROLES.ADMIN ||
    user.role === ROLES.INSTRUCTOR ||
    user.role === ROLES.STAFF
  ) {
    return { type: "all", programIds: new Set(), unscoped: false };
  }

  // Program Chairs are scoped to their assigned program (User.programId).
  if (user.role === ROLES.PC) {
    const reviewer = await prisma.user.findUnique({
      where: { id: user.id },
      select: { programId: true },
    });

    const programIds = new Set(reviewer?.programId ? [reviewer.programId] : []);

    if (programIds.size === 0) {
      // Strict: no assignment means nothing visible, not everything.
      return { type: "programs", programIds, unscoped: true };
    }

    return { type: "programs", programIds, unscoped: false };
  }

  return { type: "all", programIds: new Set(), unscoped: true };
}

// Prisma `where` fragment that limits a syllabus query to the scope. Returns
// null for an unbounded scope. An empty scope matches no row.
function syllabusProgramScopeFilter(scope) {
  if (!scope || scope.type === "all") return null;
  if (scope.programIds.size === 0) return { id: "0" }; // matches nothing
  return { curriculum: { programId: { in: [...scope.programIds] } } };
}

// Same limit for Program queries, so a program option list matches the rows a
// reviewer can see.
function programScopeFilter(scope) {
  if (!scope || scope.type === "all") return null;
  if (scope.programIds.size === 0) return { id: "0" }; // matches nothing
  return { id: { in: [...scope.programIds] } };
}

// Same limit for Curriculum queries. The program FK is on the row, so no join.
function curriculumScopeFilter(scope) {
  if (!scope || scope.type === "all") return null;
  if (scope.programIds.size === 0) return { programId: "0" }; // matches nothing
  return { programId: { in: [...scope.programIds] } };
}

// Same limit for placement (`CurriculumCourse`) queries. A placement reaches
// its program through its curriculum, so this nests one join.
function placementScopeFilter(scope) {
  if (!scope || scope.type === "all") return null;
  if (scope.programIds.size === 0) return { curriculum: { programId: "0" } }; // matches nothing
  return { curriculum: { programId: { in: [...scope.programIds] } } };
}

// Write-side check for the same scope: may this actor change rows in
// `programId`? The UI hides other programs, but this check is the boundary.
async function assertCanWriteProgram({ actor, programId }) {
  if (!actor?.id || !actor?.role) {
    throw new AppError("Cannot identify the user making this change.", 403);
  }
  const scope = await getUserProgramScope(actor);
  if (scope.type === "all") return;

  if (scope.unscoped) {
    throw new AppError(
      "Your account is not assigned to a program. An administrator must set it first.",
      403,
    );
  }
  if (!programId || !scope.programIds.has(programId)) {
    throw new AppError("You can only manage records in your own program.", 403);
  }
}

// May this actor open a draft on a placement? An instructor must be named on
// it. A PC or dean staff member needs program access. Admins need none.
async function assertCanCreateForPlacement({ actor, placement }) {
  if (!actor?.id || !actor?.role) {
    throw new AppError("Cannot identify the user creating this syllabus.", 403);
  }
  if (actor.role === ROLES.ADMIN) return;
  if (!placement) {
    throw new AppError("This course is not placed in the selected curriculum.", 400);
  }

  if (actor.role === ROLES.INSTRUCTOR) {
    const instructorIds = placement.instructors?.map((instructor) => instructor.id) ?? [];
    if (!instructorIds.includes(actor.id)) {
      throw new AppError("You are not assigned to this course placement.", 403);
    }
    return;
  }

  const programId =
    placement.curriculum?.programId ?? placement.curriculum?.program?.id ?? null;
  await assertCanWriteProgram({ actor, programId });
}

module.exports = {
  getUserProgramScope,
  syllabusProgramScopeFilter,
  programScopeFilter,
  curriculumScopeFilter,
  placementScopeFilter,
  assertCanWriteProgram,
  assertCanCreateForPlacement,
};
