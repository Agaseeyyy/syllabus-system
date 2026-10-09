"use strict";

// Public interface of the notifications module. The syllabus module dispatches
// lifecycle events through notifySyllabusEvent, the courses module announces
// roster changes through notifyCourseAssigned and assignment requests through
// notifyAssignmentRequested/Resolved; app wiring starts the email outbox job.
// Everything else (feed service, SSE hub, recipient matrix, Gmail transport,
// templates) stays internal.

const { notifySyllabusEvent } = require("./syllabus-event.dispatcher");
const { notifyCourseAssigned } = require("./course-assigned.dispatcher");
const {
  notifyAssignmentRequested,
  notifyAssignmentResolved,
} = require("./assignment-request.dispatcher");
const { startNotificationOutboxJob } = require("./email/outbox-job");

module.exports = {
  notifySyllabusEvent,
  notifyCourseAssigned,
  notifyAssignmentRequested,
  notifyAssignmentResolved,
  startNotificationOutboxJob,
};
