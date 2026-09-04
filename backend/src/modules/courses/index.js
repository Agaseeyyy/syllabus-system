"use strict";

// Public interface of the courses module. Other modules must import through
// this barrel — never from courses.service directly — so courses internals
// can move without breaking consumers. Route mounting (courses.routes.js)
// is wired by src/routes.

const coursesService = require("./courses.service");

module.exports = {
  findCourses: coursesService.findCourses,
  findCoursesAsLookup: coursesService.findCoursesAsLookup,
  createCourse: coursesService.createCourse,
  updateCourse: coursesService.updateCourse,
  deleteCourse: coursesService.deleteCourse,
  assignInstructors: coursesService.assignInstructors,
};
