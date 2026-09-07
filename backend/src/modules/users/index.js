"use strict";

// Public interface of the users module.
// Other modules must import from this file instead of users.service directly.
// The src/routes module mounts users.routes.js separately.

const { listUsers, updateUserRole } = require("./users.service");

module.exports = {
  listUsers,
  updateUserRole,
};
