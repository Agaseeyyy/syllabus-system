/**
 * Role constants and labels for the Syllabus System.
 * Keep this synced with the Prisma Role enum values.
 */

const ROLES = Object.freeze({
  ADMIN: "ADMIN",
  INSTRUCTOR: "INSTRUCTOR",
  PC: "PC",
  STAFF: "STAFF",
});

module.exports = { ROLES };