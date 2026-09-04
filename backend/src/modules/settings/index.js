"use strict";

// Public interface of the settings module. Other modules must import through
// this barrel — never from settings.service directly — so settings internals
// can move without breaking consumers.

const settingsService = require("./settings.service");

module.exports = {
  getSettings: settingsService.get,
  updateSettings: settingsService.update,
};
