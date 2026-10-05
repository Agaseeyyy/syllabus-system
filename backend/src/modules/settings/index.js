"use strict";

// Public interface of the settings module.
// Other modules must import from this file instead of settings.service directly.
// This design keeps module boundaries stable during refactoring.

const settingsService = require("./settings.service");

module.exports = {
  getSettings: settingsService.get,
  updateSettings: settingsService.update,
  assertSyllabusWindowOpen: settingsService.assertSyllabusWindowOpen,
};
