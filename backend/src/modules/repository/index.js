"use strict";

// Public interface of the repository module.
// Other modules must import from this file instead of repository.service directly.

const { archiveTermSyllabi, countTermSyllabi } = require("./repository.service");

module.exports = {
  archiveTermSyllabi,
  countTermSyllabi,
};
