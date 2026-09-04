"use strict";

// Public interface of the users module. Other modules must import through
// this barrel — never from users.service directly — so users internals can
// move without breaking consumers. Route mounting (users.routes.js) is
// wired by src/routes.

const { listUsers, updateUserRole } = require("./users.service");

module.exports = {
  listUsers,
  updateUserRole,
};
