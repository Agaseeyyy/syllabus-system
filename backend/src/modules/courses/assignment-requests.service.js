"use strict";

// The join/invite request flow (Feature C). A teacher who is not on a placement
// roster cannot rewrite it directly: they either self-join (approved by the
// people already teaching that placement, first-wins) or ask to seat a colleague
// (approved by the program's chair). The kind is derived here from the request
// shape, never trusted from the client. Transitions are guarded on PENDING so a
// concurrent second click is a no-op, and the roster change is kept in step with
// the syllabi snapshot through the shared sync helper.

const { AppError } = require("../../shared/utils/AppError");
const { prisma } = require("../../shared/lib/db");
const { getUserProgramScope } = require("../../shared/lib/program-scope");
const { ROLES, ASSIGNABLE_ROLES } = require("../../shared/constants/roles");
const { syncPlacementInstructorsToSyllabi } = require("./courses.service");

const SELF_JOIN = "SELF_JOIN";
const ADD_INSTRUCTOR = "ADD_INSTRUCTOR";

const PLACEMENT_SELECT = {
  id: true,
  curriculumId: true,
  courseId: true,
  semester: true,
  instructors: { select: { id: true, name: true } },
  course: { select: { id: true, courseCode: true, title: true } },
  curriculum: { select: { id: true, name: true, programId: true } },
};

const REQUEST_INCLUDE = {
  requester: { select: { id: true, name: true, email: true } },
  target: { select: { id: true, name: true, email: true } },
  placement: { select: PLACEMENT_SELECT },
};

function courseLabel(placement) {
  const course = placement?.course;
  if (!course) return "the course";
  return `${course.courseCode} (${course.title})`;
}

/**
 * Find the placement a request targets and refuse early when the caller has
 * already left it unaddressable (deleted, or not in that curriculum).
 */
async function loadPlacement({ courseId, curriculumId }) {
  return prisma.curriculumCourse.findUnique({
    where: { curriculumId_courseId: { curriculumId, courseId } },
    select: PLACEMENT_SELECT,
  });
}

/**
 * Ask to join a placement, or to seat another instructor on it.
 *
 * `targetUserIds` is the list of people to add. When every entry is the caller,
 * the request is a self-join; otherwise it is an invite the chair must approve.
 * A caller already on the roster is refused: adding a colleague when you already
 * teach the placement is the direct assignment path, not a request.
 */
async function createAssignmentRequest({ courseId, curriculumId, targetUserIds, actor }) {
  if (!curriculumId) {
    throw new AppError("curriculumId is required.", 400);
  }
  if (!Array.isArray(targetUserIds) || targetUserIds.length === 0) {
    throw new AppError("targetUserIds must be a non-empty array.", 400);
  }

  const uniqueTargets = [...new Set(targetUserIds)];

  const placement = await loadPlacement({ courseId, curriculumId });
  if (!placement) {
    throw new AppError("This course is not part of the specified curriculum.", 404);
  }

  // The picker only ever offers assignable people, so an unknown or a dean's
  // staff id is a bad request, not a silently dropped target.
  const teachers = await prisma.user.findMany({
    where: { id: { in: uniqueTargets }, role: { in: ASSIGNABLE_ROLES } },
    select: { id: true },
  });
  if (teachers.length !== uniqueTargets.length) {
    throw new AppError(
      "One or more of the selected instructors cannot be assigned to a course.",
      400,
    );
  }

  const rosterIds = new Set(placement.instructors.map((instructor) => instructor.id));
  if (rosterIds.has(actor.id)) {
    throw new AppError(
      "You are already assigned to this placement. Add instructors directly instead of sending a request.",
      400,
    );
  }

  const isSelfJoin = uniqueTargets.length === 1 && uniqueTargets[0] === actor.id;
  const kind = isSelfJoin ? SELF_JOIN : ADD_INSTRUCTOR;

  // A free join onto an unclaimed course: seat the caller now, no request needed.
  if (isSelfJoin && rosterIds.size === 0) {
    await prisma.curriculumCourse.update({
      where: { id: placement.id },
      data: { instructors: { connect: { id: actor.id } } },
    });
    await syncPlacementInstructorsToSyllabi({
      courseId,
      curriculumId,
      instructorIds: [actor.id],
    });
    return { directJoined: true, kind };
  }

  // Do not stack a second pending request for the same person on the same seat.
  const existingPending = await prisma.courseAssignmentRequest.findMany({
    where: {
      curriculumCourseId: placement.id,
      status: "PENDING",
      targetId: { in: uniqueTargets },
    },
    select: { targetId: true },
  });
  if (existingPending.length > 0) {
    throw new AppError(
      "There is already a pending request for one of the selected instructors on this placement.",
      409,
    );
  }

  const requests = [];
  for (const targetId of uniqueTargets) {
    const created = await prisma.courseAssignmentRequest.create({
      data: {
        curriculumCourseId: placement.id,
        requesterId: actor.id,
        targetId,
        kind,
      },
      include: REQUEST_INCLUDE,
    });
    requests.push(created);
  }

  // SELF_JOIN lands on the people already teaching the seat; ADD_INSTRUCTOR
  // lands on the program's chairs. The controller dispatches, service never does.
  const recipients = isSelfJoin
    ? placement.instructors.map((instructor) => instructor.id)
    : (await programChairIds(placement.curriculum.programId));

  return {
    directJoined: false,
    kind,
    requests,
    recipients,
    courseLabel: courseLabel(placement),
    placementName: placement.curriculum?.name,
  };
}

async function programChairIds(programId) {
  if (!programId) return [];
  const chairs = await prisma.user.findMany({
    where: { role: ROLES.PC, programId },
    select: { id: true },
  });
  return chairs.map((chair) => chair.id);
}

/**
 * The request queue.
 *
 * `scope=pending` answers differently per role, matching who may act: an
 * instructor sees self-join requests on placements they teach, a chair sees
 * invite requests inside their program, and an admin sees every open request.
 * `scope=mine` answers a caller's own open requests, so they can cancel one.
 */
async function listAssignmentRequests({ actor, scope }) {
  if (scope === "mine") {
    return prisma.courseAssignmentRequest.findMany({
      where: { requesterId: actor.id, status: "PENDING" },
      include: REQUEST_INCLUDE,
      orderBy: { createdAt: "desc" },
    });
  }

  // Pending: the work awaiting this caller's decision.
  if (actor?.role === ROLES.ADMIN) {
    return prisma.courseAssignmentRequest.findMany({
      where: { status: "PENDING" },
      include: REQUEST_INCLUDE,
      orderBy: { createdAt: "desc" },
    });
  }

  const branches = [];
  if (actor?.role === ROLES.INSTRUCTOR) {
    branches.push({
      kind: SELF_JOIN,
      placement: { instructors: { some: { id: actor.id } } },
    });
  } else if (actor?.role === ROLES.PC) {
    const scopeResult = await getUserProgramScope(actor);
    // An unassigned chair reaches nothing; `programIds` would be empty.
    branches.push({
      kind: ADD_INSTRUCTOR,
      placement: { curriculum: { programId: { in: [...scopeResult.programIds] } } },
    });
  }

  if (branches.length === 0) return [];

  return prisma.courseAssignmentRequest.findMany({
    where: { status: "PENDING", OR: branches },
    include: REQUEST_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
}

/**
 * Whether `actor` may decide this request.
 *
 * A self-join is the existing roster's call — or a chair's — but never the
 * requester's own. An invite is the chair's call alone. Admins decide anything.
 */
async function mayDecide(request, actor) {
  if (actor?.role === ROLES.ADMIN) return true;
  if (request.requesterId === actor.id) {
    throw new AppError("You cannot approve or reject your own request.", 403);
  }

  const placement = request.placement;
  const rosterIds = new Set(placement.instructors.map((instructor) => instructor.id));

  if (request.kind === SELF_JOIN) {
    if (rosterIds.has(actor.id)) return true;
    // A chair of that program may decide it too.
    if (actor?.role === ROLES.PC) {
      const scope = await getUserProgramScope(actor);
      if (scope.programIds.has(placement.curriculum?.programId)) return true;
    }
    throw new AppError("You are not allowed to decide this request.", 403);
  }

  // ADD_INSTRUCTOR: the program's chair, and only the program's chair.
  if (actor?.role === ROLES.PC) {
    const scope = await getUserProgramScope(actor);
    if (scope.programIds.has(placement.curriculum?.programId)) return true;
  }
  throw new AppError("You are not allowed to decide this request.", 403);
}

async function loadDecidableRequest({ requestId, action, actor }) {
  const request = await prisma.courseAssignmentRequest.findUnique({
    where: { id: requestId },
    include: REQUEST_INCLUDE,
  });
  if (!request) {
    throw new AppError("Assignment request not found.", 404);
  }

  if (action === "cancel") {
    if (request.requesterId !== actor.id) {
      throw new AppError("Only the requester can cancel a request.", 403);
    }
  } else {
    await mayDecide(request, actor);
  }

  return request;
}

/**
 * Approve a request. The guarded flip and the roster connect run in one
 * transaction so two deciders clicking at once produce a single join; the loser
 * gets `resolved: false` and dispatches nothing. The syllabi snapshot is synced
 * after the transaction, using the placement's full roster plus the new target.
 */
async function approveRequest({ requestId, actor }) {
  const request = await loadDecidableRequest({ requestId, action: "approve", actor });

  const rosterIds = request.placement.instructors.map((instructor) => instructor.id);
  const alreadyRostered = rosterIds.includes(request.targetId);

  const flipped = await prisma.$transaction(async (tx) => {
    const updated = await tx.courseAssignmentRequest.updateMany({
      where: { id: requestId, status: "PENDING" },
      data: { status: "APPROVED", resolvedById: actor.id, resolvedAt: new Date() },
    });
    if (updated.count !== 1) return false;

    if (!alreadyRostered) {
      await tx.curriculumCourse.update({
        where: { id: request.placement.id },
        data: { instructors: { connect: { id: request.targetId } } },
      });
    }
    return true;
  });

  if (!flipped) return { resolved: false, request: null };

  const newRosterIds = alreadyRostered ? rosterIds : [...rosterIds, request.targetId];
  await syncPlacementInstructorsToSyllabi({
    courseId: request.placement.courseId,
    curriculumId: request.placement.curriculumId,
    instructorIds: newRosterIds,
  });

  const decided = await prisma.courseAssignmentRequest.findUnique({
    where: { id: requestId },
    include: REQUEST_INCLUDE,
  });

  return {
    resolved: true,
    approved: true,
    request: decided,
    courseLabel: courseLabel(decided.placement),
    placementName: decided.placement.curriculum?.name,
    semester: decided.placement.semester,
  };
}

/**
 * Reject a request. Same guarded flip as approve; nothing is connected, only the
 * outcome is recorded and the requester is told.
 */
async function rejectRequest({ requestId, actor }) {
  await loadDecidableRequest({ requestId, action: "reject", actor });

  const flipped = await prisma.courseAssignmentRequest.updateMany({
    where: { id: requestId, status: "PENDING" },
    data: { status: "REJECTED", resolvedById: actor.id, resolvedAt: new Date() },
  });

  if (flipped.count !== 1) return { resolved: false, request: null };

  const decided = await prisma.courseAssignmentRequest.findUnique({
    where: { id: requestId },
    include: REQUEST_INCLUDE,
  });

  return {
    resolved: true,
    approved: false,
    request: decided,
    courseLabel: courseLabel(decided.placement),
    placementName: decided.placement.curriculum?.name,
  };
}

/**
 * Cancel an open request. Requester-only, and guarded so a request that was
 * already decided cannot be cancelled out from under its approver.
 */
async function cancelRequest({ requestId, actor }) {
  await loadDecidableRequest({ requestId, action: "cancel", actor });

  const flipped = await prisma.courseAssignmentRequest.updateMany({
    where: { id: requestId, requesterId: actor.id, status: "PENDING" },
    data: { status: "CANCELLED", resolvedById: actor.id, resolvedAt: new Date() },
  });

  if (flipped.count !== 1) return { resolved: false };

  const request = await prisma.courseAssignmentRequest.findUnique({
    where: { id: requestId },
    include: REQUEST_INCLUDE,
  });
  return { resolved: true, request };
}

module.exports = {
  createAssignmentRequest,
  listAssignmentRequests,
  approveRequest,
  rejectRequest,
  cancelRequest,
};
