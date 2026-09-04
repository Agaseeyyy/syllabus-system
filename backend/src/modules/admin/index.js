"use strict";

// Public interface of the admin module. Other modules must import through
// this barrel — never from audit.service / ai-config.service /
// book-sync-admin.service directly — so admin internals can move without
// breaking consumers. Route mounting (admin.routes.js) is wired by src/routes.

const { recordAudit, AUDIT_ACTIONS } = require("./audit.service");

module.exports = {
  recordAudit,
  AUDIT_ACTIONS,
};
