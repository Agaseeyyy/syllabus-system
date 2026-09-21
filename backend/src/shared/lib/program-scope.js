const { prisma } = require("./db");
const { AppError } = require("../utils/AppError");
const { ROLES } = require("../constants/roles");

/**
 * Program scope for every reviewer-facing list and write.
 *
 * Every syllabus row carries a required `curriculumId`, and every curriculum
 * belongs to exactly one program, so `syllabus -> curriculum -> program` is a
 * complete, always-present attribution chain. Nothing needs to be denormalized
 * onto the syllabus itself.
 *
 * A reviewer's program is admin-assigned through `User.programId`, set from
 * Admin -> Users, and takes effect immediately; no re-login is required. A
 * reviewer oversees exactly one program, but a program can have several
 * reviewers, so the FK lives on the user row.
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

  // PC and Dean Staff are scoped to their assigned program (User.programId).
  if (user.role === ROLES.PC || user.role === ROLES.STAFF) {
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

/**
 * Same restriction expressed against `Curriculum` queries. A curriculum is
 * owned by exactly one program, so the FK is on the row itself and needs no
 * join.
 */
function curriculumScopeFilter(scope) {
  if (!scope || scope.type === "all") return null;
  if (scope.programIds.size === 0) return { programId: "0" }; // matches nothing
  return { programId: { in: [...scope.programIds] } };
}

/**
 * Same restriction expressed against `CurriculumCourse` (course placement)
 * queries. A placement reaches its program through its curriculum, so the
 * fragment nests one join and can be dropped into a `where`, a `some`, or a
 * relation filter unchanged.
 */
function placementScopeFilter(scope) {
  if (!scope || scope.type === "all") return null;
  if (scope.programIds.size === 0) return { curriculum: { programId: "0" } }; // matches nothing
  return { curriculum: { programId: { in: [...scope.programIds] } } };
}

/**
 * Authorisation for the write side of the same scope: may this user create or
 * change anything that belongs to `programId`.
 *
 * The lists a reviewer sees are program-scoped, so a write endpoint that skips
 * the check would let any Program Chair or dean staff reach the rows their own
 * screens hide — the curriculum of another program is one identifier away.
 * Hiding it in the UI is not the boundary; this is.
 *
 * @param {Object} actor Authenticated user, needs `id` and `role`.
 * @param {String|null} programId The program the row belongs to, or will.
 */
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

/**
 * Authorisation for the write side of the same scope: may this user open a new
 * draft on a curriculum placement.
 *
 * Two different reaches, because the two roles do different jobs. An instructor
 * authors their own course, so the placement has to name them — otherwise any
 * teacher could file a document against a colleague's course by posting its ids.
 * A Program Chair or dean staff files documents for the program they run, which
 * includes carrying a colleague's paperwork in, so their reach is the program and
 * not their own teaching list. `updateDraft` already admits a `creatorId` who is
 * not a named teacher, so a narrower rule here would open drafts that only an
 * admin could then edit. Admins hold no teaching assignment at all and need to
 * seed or repair rows, so they pass.
 *
 * A placement row is required of every role. The active-term gate has nothing to
 * compare when the placement is missing, so without this check a draft could be
 * filed against a curriculumId that resolves to no row, and it would carry no
 * term, instructor or curriculum data.
 *
 * @param {Object} actor Authenticated user, needs `id` and `role`.
 * @param {Object|null} placement `curriculumCourse` row with `instructors` and
 *   its curriculum's program selected, or null when the course is not placed.
 */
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
