"use strict";

// Public interface of the courses module. Other modules must import through
// this barrel — never from courses.service directly — so courses internals
// can move without breaking consumers. Route mounting (courses.routes.js)
// is wired by src/routes.

const coursesService = require("./courses.service");

module.exports = {
  createCourse: coursesService.createCourse,
};
