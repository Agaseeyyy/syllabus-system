"use strict";

// Public interface of the notifications module. The syllabus module dispatches
// lifecycle events through notifySyllabusEvent, the courses module announces
// roster changes through notifyCourseAssigned and approval transitions through
// notifyApprovalPending/Decided; app wiring starts the email outbox job.
// Everything else (feed service, SSE hub, recipient matrix, Gmail transport,
// templates) stays internal.

const { notifySyllabusEvent } = require("./syllabus-event.dispatcher");
const { notifyCourseAssigned } = require("./course-assigned.dispatcher");
const {
  notifyApprovalPending,
  notifyApprovalDecided,
} = require("./approval.dispatcher");
const {
  notifyAssignmentRequested,
  notifyAssignmentResolved,
} = require("./assignment-request.dispatcher");
const { startNotificationOutboxJob } = require("./email/outbox-job");

module.exports = {
  notifySyllabusEvent,
  notifyCourseAssigned,
  notifyApprovalPending,
  notifyApprovalDecided,
  notifyAssignmentRequested,
  notifyAssignmentResolved,
  startNotificationOutboxJob,
};
