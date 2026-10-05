"use strict";

const service = require("./assignment-requests.service");
const {
  notifyAssignmentRequested,
  notifyAssignmentResolved,
} = require("../notifications");

async function createAssignmentRequest(req, res, next) {
  try {
    const result = await service.createAssignmentRequest({
      courseId: req.params.courseId,
      curriculumId: req.body?.curriculumId,
      targetUserIds: req.body?.targetUserIds,
      actor: req.user,
    });

    if (result.directJoined) {
      return res.status(201).json({
        message: "You joined the course.",
        directJoined: true,
        kind: result.kind,
      });
    }

    // Fire-and-forget: the people who must decide learn a request is waiting.
    notifyAssignmentRequested({
      requesterUserId: req.user.id,
      recipientUserIds: result.recipients,
      kind: result.kind,
      courseLabel: result.courseLabel,
      placementName: result.placementName,
    });

    res.status(201).json({
      message: "Assignment request sent.",
      requests: result.requests,
    });
  } catch (err) {
    next(err);
  }
}

async function listAssignmentRequests(req, res, next) {
  try {
    const requests = await service.listAssignmentRequests({
      actor: req.user,
      scope: req.query.scope,
    });
    res.json({ requests });
  } catch (err) {
    next(err);
  }
}

// approve/reject mirror the create flow: only the call that actually flipped the
// PENDING row notifies, so two deciders cannot deliver the news twice.
async function approveAssignmentRequest(req, res, next) {
  try {
    const result = await service.approveRequest({
      requestId: req.params.id,
      actor: req.user,
    });

    if (result.resolved) {
      notifyAssignmentResolved({
        resolverUserId: req.user.id,
        targetUserId: result.request.targetId,
        requesterUserId: result.request.requesterId,
        approved: true,
        kind: result.request.kind,
        courseLabel: result.courseLabel,
        placementName: result.placementName,
        semester: result.semester,
      });
    }

    res.json({ message: "Request approved.", request: result.request });
  } catch (err) {
    next(err);
  }
}

async function rejectAssignmentRequest(req, res, next) {
  try {
    const result = await service.rejectRequest({
      requestId: req.params.id,
      actor: req.user,
    });

    if (result.resolved) {
      notifyAssignmentResolved({
        resolverUserId: req.user.id,
        targetUserId: result.request.targetId,
        requesterUserId: result.request.requesterId,
        approved: false,
        kind: result.request.kind,
        courseLabel: result.courseLabel,
        placementName: result.placementName,
      });
    }

    res.json({ message: "Request rejected.", request: result.request });
  } catch (err) {
    next(err);
  }
}

async function cancelAssignmentRequest(req, res, next) {
  try {
    const result = await service.cancelRequest({
      requestId: req.params.id,
      actor: req.user,
    });
    res.json({ message: "Request cancelled.", request: result.request });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createAssignmentRequest,
  listAssignmentRequests,
  approveAssignmentRequest,
  rejectAssignmentRequest,
  cancelAssignmentRequest,
};
