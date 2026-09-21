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

/**
 * The roles a course placement may name as its teacher.
 *
 * `role` marks an account's job rather than its teaching status, so a registrar
 * or a systems administrator who picks up a class part-time is a legitimate
 * instructor link, and a chair must not be shown a picker that hides someone
 * the placement could hold. Both halves of the assignment flow read this one
 * list: the picker that offers people and the write that accepts them.
 */
const ASSIGNABLE_ROLES = Object.freeze([ROLES.INSTRUCTOR, ROLES.PC, ROLES.ADMIN]);

module.exports = { ROLES, ASSIGNABLE_ROLES };