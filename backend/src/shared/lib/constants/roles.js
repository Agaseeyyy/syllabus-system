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

const ROLE_LABELS = Object.freeze({
  [ROLES.ADMIN]: "Admin",
  [ROLES.INSTRUCTOR]: "Instructor",
  [ROLES.PC]: "Program Chair",
  [ROLES.STAFF]: "Dean Staff",
});

module.exports = { ROLES, ROLE_LABELS };