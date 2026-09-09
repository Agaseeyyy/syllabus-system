const { prisma } = require("../../shared/lib/db");
const { ROLES } = require("../../shared/constants/roles");

async function listUsers(role, { includeAdmins = true } = {}) {
  if (role === "INSTRUCTOR") {
    return listInstructorsWithStats();
  }

  return prisma.user.findMany({
    where: {
      ...(role ? { role } : {}),
      ...(includeAdmins ? {} : { role: { not: ROLES.ADMIN } }),
    },
    select: { id: true, name: true, email: true, image: true, role: true },
    orderBy: { name: "asc" },
  });
}

async function listInstructorsWithStats() {
  const instructors = await prisma.user.findMany({
    where: { role: "INSTRUCTOR" },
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
    },
    select: { courseId: true, curriculumId: true },
  });

  const approvedPairs = new Set(
    approvedSyllabi.map((syllabus) => `${syllabus.courseId}:${syllabus.curriculumId}`),
  );

  return instructors.map((instructor) => {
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

module.exports = { listUsers, updateUserRole };
