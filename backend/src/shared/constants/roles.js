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

// Higher number = more authority. Used for privilege-escalation checks.
const ROLE_RANK = Object.freeze({
  [ROLES.INSTRUCTOR]: 1,
  [ROLES.STAFF]: 2,
  [ROLES.PC]: 3,
  [ROLES.ADMIN]: 4,
});

module.exports = { ROLES, ROLE_LABELS, ROLE_RANK };