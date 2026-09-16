const { prisma } = require("../../shared/lib/db");
const { ROLES } = require("../../shared/constants/roles");

// Roles that can teach: faculty management lists both with the same
// assignment-based progress stats.
const TEACHING_ROLES = ["INSTRUCTOR", "PC"];

async function listUsers(role, { includeAdmins = true } = {}) {
  const roles = role
    ? role.split(",").map((r) => r.trim()).filter(Boolean)
    : [];
  if (roles.length > 0 && roles.every((r) => TEACHING_ROLES.includes(r))) {
    return listTeachingUsersWithStats(roles);
  }

  const users = await prisma.user.findMany({
    where: {
      ...(role ? { role } : {}),
      ...(includeAdmins ? {} : { role: { not: ROLES.ADMIN } }),
    },
    select: { id: true, name: true, email: true, image: true, role: true },
    orderBy: { name: "asc" },
  });

  return attachChairPrograms(users);
}

async function listTeachingUsersWithStats(roles) {
  const instructors = await prisma.user.findMany({
    where: { role: { in: roles } },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      image: true,
      title: true,
      curriculumCourseAssignments: {
        select: {
          courseId: true,
          curriculumId: true,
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
        instructor.curriculumCourseAssignments.map((assignment) => assignment.courseId),
      ),
    ),
  ];
  const curriculumIds = [
    ...new Set(
      instructors.flatMap((instructor) =>
        instructor.curriculumCourseAssignments.map((assignment) => assignment.curriculumId),
      ),
    ),
  ];

  const approvedSyllabi = await prisma.syllabus.findMany({
    where: {
      status: "APPROVED",
      courseId: { in: courseIds },
      curriculumId: { in: curriculumIds },
      // Archived approved rows must not count as completed progress —
      // they are hidden everywhere else in the app.
      OR: [{ archived: null }, { archived: false }],
    },
    select: { courseId: true, curriculumId: true },
  });

  const approvedPairs = new Set(
    approvedSyllabi.map((syllabus) => `${syllabus.courseId}:${syllabus.curriculumId}`),
  );

  const instructorsWithStats = instructors.map((instructor) => {
    const assignedCourses = [
      ...new Set(
        instructor.curriculumCourseAssignments.map((assignment) => assignment.course.courseCode),
      ),
    ];
    const totalCourses = assignedCourses.length;
    const approvedCount = new Set(
      instructor.curriculumCourseAssignments
        .filter((assignment) =>
          approvedPairs.has(`${assignment.courseId}:${assignment.curriculumId}`),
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
      assignedCourses,
      totalCourses,
      approvedCount,
      progress,
    };
  });

  return attachChairPrograms(instructorsWithStats);
}

// Maps the program each user chairs onto the user objects in a single query.
async function attachChairPrograms(users) {
  const userIds = users.map((user) => user.id);
  if (userIds.length === 0) {
    return users;
  }
  const programs = await prisma.program.findMany({
    where: { chairId: { in: userIds } },
    select: { id: true, name: true, chairId: true },
  });
  const chairProgramByUserId = new Map(
    programs.map((program) => [program.chairId, { id: program.id, name: program.name }]),
  );
  return users.map((user) => ({
    ...user,
    chairProgram: chairProgramByUserId.get(user.id) || null,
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
    select: { id: true },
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

  let chairProgram = null;
  if (!programId) {
    // Clear the assignment, if there is one.
    await prisma.program.updateMany({
      where: { chairId: id },
      data: { chairId: null },
    });
  } else {
    // A user chairs at most one program: drop any existing assignment first so
    // the new program fully replaces the old one instead of leaving a second,
    // stale scope behind.
    await prisma.program.updateMany({
      where: { chairId: id },
      data: { chairId: null },
    });
    await prisma.program.update({
      where: { id: programId },
      data: { chairId: id },
    });
    chairProgram = await prisma.program.findUnique({
      where: { id: programId },
      select: { id: true, name: true },
    });
  }

  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, role: true },
  });
  return { ...user, chairProgram };
}

module.exports = { listUsers, updateUserRole, updateUserProgram };
