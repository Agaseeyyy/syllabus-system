const { prisma } = require("../../shared/lib/db");
const { ROLES, ROLE_RANK } = require("../../shared/constants/roles");

async function listUsers(role, { includeAdmins = true } = {}) {
  if (role === "INSTRUCTOR") {
    return listInstructorsWithStats();
  }

  return prisma.user.findMany({
    where: {
      ...(role ? { role } : {}),
      ...(includeAdmins ? {} : { role: { not: ROLES.ADMIN } }),
    },
    select: { id: true, name: true, email: true, role: true },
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
      title: instructor.title,
      assignedCourses,
      totalCourses,
      approvedCount,
      progress,
    };
  });
}

async function updateUserRole(id, role, { actorRole } = {}) {
  const validRoles = Object.values(ROLES);
  if (!validRoles.includes(role)) {
    const error = new Error("Invalid role");
    error.status = 400;
    throw error;
  }

  const actorRank = ROLE_RANK[actorRole];
  if (!actorRank) {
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

  if (actorRole !== ROLES.ADMIN) {
    // Cannot modify peers or superiors (e.g. dean-staff editing an admin),
    // and cannot grant a role at or above the actor's own level (no
    // self-escalation, e.g. dean-staff promoting themselves to program chair).
    if (ROLE_RANK[target.role] >= actorRank || ROLE_RANK[role] >= actorRank) {
      const error = new Error("Forbidden: cannot assign this role");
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
