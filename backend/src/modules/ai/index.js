"use strict";

// Public interface of the ai module. Other modules and scripts must import
// through this barrel — never from ai.service / utils/* / references/*
// directly — so ai internals can move without breaking consumers.
// Route mounting (ai.routes.js) is wired by src/routes, not here.

const { generateSyllabusSuggestion } = require("./ai.service");

module.exports = {
  generateSyllabusSuggestion,
};
