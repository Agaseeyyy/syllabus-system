"use strict";

// Boot-time scheduling only: the periodic safety net that drains whatever the
// inline post-enqueue drain did not finish (restarts, throttling). The send
// pipeline itself lives in email/outbox.service.js.

const cron = require("node-cron");
const { drainEmailOutbox } = require("./outbox.service");

function startNotificationOutboxJob() {
  cron.schedule("* * * * *", () => {
    drainEmailOutbox().catch((err) =>
      console.error("[email-outbox] cron drain failed:", err?.message),
    );
  });
}

module.exports = { startNotificationOutboxJob };
