const { prisma } = require("../../shared/lib/db");
const { AppError } = require("../../shared/utils/AppError");
const { ROLES, ASSIGNABLE_ROLES } = require("../../shared/constants/roles");
const programScopeService = require("../../shared/lib/program-scope");
const {
  TEACHING_ROLES,
  USER_SELECT,
  parseSort,
  buildOrderBy,
  buildNeedsAssignmentWhere,
} = require("./users.query");

async function listUsers(
  role,
  {
    includeAdmins = true,
    page,
    pageSize,
    query = "",
    programId,
    needsAssignment = false,
    assignable = false,
    sort,
    actor = null,
  } = {},
) {
  const roles = role
    ? role
        .split(",")
        .map((r) => r.trim())
        .filter(Boolean)
    : [];
  const orderBy = buildOrderBy(parseSort(sort));

  // Faculty lists carry per-user assignment stats and have no admin table, so
  // they keep loading every row in one array. PC/dean staff only see placements
  // in their own program. The picker is not that list, so it stays out of this
  // branch rather than having its flag quietly ignored.
  if (!assignable && roles.length > 0 && roles.every((r) => TEACHING_ROLES.includes(r))) {
    return listTeachingUsersWithStats(roles, { actor });
  }

  const where = {
    ...(needsAssignment ? buildNeedsAssignmentWhere() : {}),
    ...(role ? { role } : {}),
    ...(includeAdmins ? {} : { role: { not: ROLES.ADMIN } }),
    // The assignment picker wants whoever may hold a placement, which includes
    // the administrators who teach part-time. It replaces the role filter above
    // rather than narrowing it, so a caller cannot widen the set with `role`.
    ...(assignable ? { role: { in: ASSIGNABLE_ROLES } } : {}),
    ...(query.trim()
      ? {
          OR: [
            { name: { contains: query.trim(), mode: "insensitive" } },
            { email: { contains: query.trim(), mode: "insensitive" } },
          ],
        }
      : {}),
    ...(programId ? { programId } : {}),
  };

  const limit = Math.max(1, Math.min(100, parseInt(pageSize, 10) || 10));
  const skip = (Math.max(1, parseInt(page, 10) || 1) - 1) * limit;

  // Pagination is opt-in: only the admin table sends a page.
  if (page === undefined && pageSize === undefined) {
    const users = await prisma.user.findMany({ where, select: USER_SELECT, orderBy });
    return attachChairPrograms(users);
  }

  const [users, total] = await Promise.all([
    prisma.user.findMany({ where, select: USER_SELECT, orderBy, skip, take: limit }),
    prisma.user.count({ where }),
  ]);

  const usersWithPrograms = await attachChairPrograms(users);
  return {
    users: usersWithPrograms,
    total,
    page: Math.floor(skip / limit) + 1,
    pageSize: limit,
  };
}

async function listTeachingUsersWithStats(roles, { actor = null } = {}) {
  const scope = await programScopeService.getUserProgramScope(actor);
  const syllabusScope = programScopeService.syllabusProgramScopeFilter(scope);
  // `type: "all"` has no program list, so only a bounded scope filters rows.
  const assignmentScope =
    scope && scope.type === "programs"
      ? { programId: { in: [...scope.programIds] } }
      : null;

  const instructors = await prisma.user.findMany({
    where: { role: { in: roles } },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      image: true,
      title: true,
      // Needed by attachChairPrograms below; without it the joined program is
      // always null and the faculty table can never show a reviewer's program.
      programId: true,
      siasInstructorCode: true,
      programCourseAssignments: {
        // A reviewer's scope is program-level, so placements outside it are
        // invisible to them and must not feed their course counts.
        where: assignmentScope ?? undefined,
        select: {
          courseId: true,
          programId: true,
          course: { select: { courseCode: true } },
        },
        orderBy: { course: { courseCode: "asc" } },
      },
    },
    orderBy: { name: "asc" },
  });

  const courseIds = [
    ...new Set(
      instructors.flatMap((instructor) =>
        instructor.programCourseAssignments.map((assignment) => assignment.courseId),
      ),
    ),
  ];
  const programIds = [
    ...new Set(
      instructors.flatMap((instructor) =>
        instructor.programCourseAssignments.map((assignment) => assignment.programId),
      ),
    ),
  ];

  // The counts are per-viewer too: an approved syllabus in a program the
  // reviewer cannot see is not their progress. Both filters now address the
  // same scalar, so intersect them instead of letting one overwrite the other.
  const scopeProgramIds =
    syllabusScope?.programId === "0" ? [] : syllabusScope?.programId?.in ?? null;
  const visibleProgramIds =
    scopeProgramIds === null
      ? programIds
      : programIds.filter((id) => scopeProgramIds.includes(id));

  const approvedSyllabi = await prisma.syllabus.findMany({
    where: {
      status: "APPROVED",
      courseId: { in: courseIds },
      programId: { in: visibleProgramIds },
      // Archived approved rows do not count as progress.
      OR: [{ archived: null }, { archived: false }],
    },
    select: { courseId: true, programId: true },
  });

  const approvedPairs = new Set(
    approvedSyllabi.map((syllabus) => `${syllabus.courseId}:${syllabus.programId}`),
  );

  const instructorsWithStats = instructors.map((instructor) => {
    const assignedCourses = [
      ...new Set(
        instructor.programCourseAssignments.map((assignment) => assignment.course.courseCode),
      ),
    ];
    const totalCourses = assignedCourses.length;
    const approvedCount = new Set(
      instructor.programCourseAssignments
        .filter((assignment) =>
          approvedPairs.has(`${assignment.courseId}:${assignment.programId}`),
        )
        .map((assignment) => assignment.courseId),
    ).size;
    const progress = totalCourses === 0 ? 0 : Math.round((approvedCount / totalCourses) * 100);

    return {
      id: instructor.id,
      name: instructor.name,
      email: instructor.email,
      role: instructor.role,
      image: instructor.image,
      title: instructor.title,
      programId: instructor.programId,
      siasInstructorCode: instructor.siasInstructorCode,
      assignedCourses,
      totalCourses,
      approvedCount,
      progress,
    };
  });

  return attachChairPrograms(instructorsWithStats);
}

// A reviewer has one admin-assigned program, carried as `User.programId`, and a
// program is shared by every reviewer on it, so the row is joined once here.
async function attachChairPrograms(users) {
  const programIds = [...new Set(users.map((user) => user.programId).filter(Boolean))];
  if (programIds.length === 0) {
    return users.map((user) => ({ ...user, chairProgram: null }));
  }
  const programs = await prisma.program.findMany({
    where: { id: { in: programIds } },
    select: { id: true, name: true },
  });
  const programById = new Map(programs.map((program) => [program.id, program]));
  return users.map((user) => ({
    ...user,
    chairProgram: programById.get(user.programId ?? "") ?? null,
  }));
}

async function updateUserRole(id, role, { actorId, actorRole } = {}) {
  const validRoles = Object.values(ROLES);
  if (!validRoles.includes(role)) {
    const error = new Error("Invalid role");
    error.status = 400;
    throw error;
  }

  if (!actorRole) {
    const error = new Error("Forbidden: missing actor role");
    error.status = 403;
    throw error;
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, role: true },
  });
  if (!target) {
    const error = new Error("User not found");
    error.status = 404;
    throw error;
  }

  // No one may change their own role through this endpoint.
  if (target.id === actorId) {
    const error = new Error("Forbidden: cannot change your own role");
    error.status = 403;
    throw error;
  }

  // Admin accounts are out of bounds for everyone except other admins,
  // and admins are the only ones who may grant the ADMIN role.
  if (actorRole !== ROLES.ADMIN) {
    if (target.role === ROLES.ADMIN || role === ROLES.ADMIN) {
      const error = new Error("Forbidden: admin accounts can only be managed by admins");
      error.status = 403;
      throw error;
    }
  }

  return prisma.user.update({
    where: { id },
    data: { role },
    select: { id: true, name: true, email: true, role: true },
  });
}

async function updateUserProgram(id, programId, { actorId } = {}) {
  if (!actorId) {
    const error = new Error("Forbidden: missing actor id");
    error.status = 403;
    throw error;
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, role: true },
  });
  if (!target) {
    const error = new Error("User not found");
    error.status = 404;
    throw error;
  }

  // No one may change their own program.
  if (target.id === actorId) {
    const error = new Error("Forbidden: cannot change your own program");
    error.status = 403;
    throw error;
  }

  // Only Program Chairs have a program scope; dean staff are roleless, and no
  // other role reads a user's programId.
  if (target.role !== ROLES.PC) {
    const error = new Error("Only Program Chairs can be assigned a program");
    error.status = 400;
    throw error;
  }

  if (programId) {
    const program = await prisma.program.findUnique({
      where: { id: programId },
      select: { id: true },
    });
    if (!program) {
      const error = new Error("Program not found");
      error.status = 400;
      throw error;
    }
  }

  // The FK is on the user row, so setting it never touches another reviewer's
  // assignment: two reviewers can share one program.
  const user = await prisma.user.update({
    where: { id },
    data: { programId: programId || null },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      program: { select: { id: true, name: true } },
    },
  });
  return { ...user, chairProgram: user.program };
}

async function updateUserSiasCode(id, code, { actorId } = {}) {
  if (!actorId) {
    const error = new Error("Forbidden: missing actor id");
    error.status = 403;
    throw error;
  }

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!target) {
    const error = new Error("User not found");
    error.status = 404;
    throw error;
  }

  // Empty clears the mapping. SIAS codes are short staff identifiers; keep
  // the stored form stable so the sync's normalized comparison is exact.
  const normalized = String(code ?? "").trim().toUpperCase();
  if (normalized && !/^[A-Z0-9][A-Z0-9 ._-]{0,31}$/.test(normalized)) {
    const error = new Error(
      "SIAS code may contain letters, numbers, spaces, dots, underscores, and hyphens.",
    );
    error.status = 400;
    throw error;
  }

  try {
    return await prisma.user.update({
      where: { id },
      data: { siasInstructorCode: normalized || null },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        siasInstructorCode: true,
      },
    });
  } catch (error) {
    if (error?.code === "P2002") {
      const conflict = new Error(
        "That SIAS code is already assigned to another user.",
      );
      conflict.status = 409;
      throw conflict;
    }
    throw error;
  }
}

const PROFILE_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  title: true,
  credentials: true,
  profileCompletedAt: true,
  programId: true,
};

async function getMyProfile(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: PROFILE_SELECT,
  });
  if (!user) throw new AppError("User not found.", 404);
  return user;
}

async function updateMyProfile(userId, { title, credentials } = {}) {
  const position = typeof title === "string" ? title.trim() : "";
  // Post-nominals are stored as a plain list; the signatory renderer owns the
  // commas, so both "MIT PhD" and a pasted "MIT, PhD" normalize to one form.
  const suffix =
    typeof credentials === "string"
      ? credentials.replace(/,/g, " ").replace(/\s+/g, " ").trim()
      : "";

  if (!position) throw new AppError("Position is required.", 400);
  if (position.length > 120) {
    throw new AppError("Position must be 120 characters or fewer.", 400);
  }
  if (suffix.length > 80) {
    throw new AppError("Credentials must be 80 characters or fewer.", 400);
  }

  return prisma.user.update({
    where: { id: userId },
    data: {
      title: position,
      credentials: suffix || null,
      profileCompletedAt: new Date(),
    },
    select: PROFILE_SELECT,
  });
}

module.exports = {
  listUsers,
  getMyProfile,
  updateMyProfile,
  updateUserRole,
  updateUserProgram,
  updateUserSiasCode,
};
