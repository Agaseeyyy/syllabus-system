"use strict";

// Owner of the event → recipient matrix: which users learn about a syllabus
// lifecycle event. The actor is filtered out by the dispatcher, not here.

const { prisma } = require("../../shared/lib/db");
const { ROLES } = require("../../shared/constants/roles");

const RECIPIENT_SELECT = { select: { id: true, email: true } };

async function usersByIds(ids) {
  return prisma.user.findMany({ where: { id: { in: [...ids] } }, ...RECIPIENT_SELECT });
}

async function programRoleUsers(role, programId) {
  return prisma.user.findMany({ where: { role, programId }, ...RECIPIENT_SELECT });
}

async function adminUsers() {
  return prisma.user.findMany({ where: { role: ROLES.ADMIN }, ...RECIPIENT_SELECT });
}

/**
 * Recipient sets per event type (see plan matrix): submissions reach the
 * program's PCs (admins when the syllabus has no curriculum), review outcomes
 * reach the authoring instructors, and staff returns also loop in the PCs.
 */
async function resolveRecipients(type, syllabus) {
  const programId = syllabus.curriculum?.programId;

  if (type === "SYLLABUS_SUBMITTED") {
    if (programId) return programRoleUsers(ROLES.PC, programId);
    return adminUsers();
  }

  const authorIds = new Set(
    [syllabus.creatorId, ...syllabus.instructors.map((u) => u.id)].filter(Boolean),
  );
  const authors = await usersByIds(authorIds);
  if (type !== "SYLLABUS_RETURNED" || !programId) return authors;

  const pcs = await programRoleUsers(ROLES.PC, programId);
  const byId = new Map(authors.map((u) => [u.id, u]));
  for (const pc of pcs) byId.set(pc.id, pc);
  return [...byId.values()];
}

module.exports = { resolveRecipients, programRoleUsers, adminUsers };
