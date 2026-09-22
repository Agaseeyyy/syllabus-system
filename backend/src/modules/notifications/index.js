"use strict";

// Public interface of the notifications module. The syllabus module dispatches
// lifecycle events through notifySyllabusEvent only; app wiring starts the
// email outbox job. Everything else (feed service, SSE hub, recipient matrix,
// Gmail transport, templates) stays internal.

const { notifySyllabusEvent } = require("./syllabus-event.dispatcher");
const { startNotificationOutboxJob } = require("./email/outbox-job");

module.exports = {
  notifySyllabusEvent,
  startNotificationOutboxJob,
};
