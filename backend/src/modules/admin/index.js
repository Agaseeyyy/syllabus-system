"use strict";

// Public interface of the admin module.
// Other modules must import from this file instead of individual service files directly.
// This structure keeps module boundaries stable during refactoring.

const { recordAudit, AUDIT_ACTIONS } = require("./audit.service");

module.exports = {
  recordAudit,
  AUDIT_ACTIONS,
};
