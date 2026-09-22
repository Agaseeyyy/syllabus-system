"use strict";

// Public interface of the notifications module. The syllabus module dispatches
// lifecycle events through notifySyllabusEvent only; app wiring starts the
// email outbox job. Everything else (SSE hub, Gmail transport, templates)
// stays internal.

const notificationsService = require("./notifications.service");
const { startNotificationOutboxJob } = require("./email/outbox.service");

module.exports = {
  notifySyllabusEvent: notificationsService.notifySyllabusEvent,
  startNotificationOutboxJob,
};
