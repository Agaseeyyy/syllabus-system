"use strict";

const { prisma } = require("../../shared/lib/db");
const { ROLES } = require("../../shared/constants/roles");
const sseHub = require("./sse-hub");
const { buildNotificationContent, buildEmailText } = require("./email/templates");
const { enqueueEmail } = require("./email/outbox.service");

const RECIPIENT_SELECT = { select: { id: true, email: true } };

async function listNotifications({ userId, limit, offset }) {
  const capped = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const skip = Math.max(Number.isInteger(Number(offset)) ? Number(offset) : 0, 0);
  const [rows, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      skip,
      // One extra row to answer hasMore without a second count query.
      take: capped + 1,
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        syllabusId: true,
        actorId: true,
        readAt: true,
        createdAt: true,
      },
    }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return {
    items: rows.slice(0, capped),
    unreadCount,
    hasMore: rows.length > capped,
  };
}

async function markRead({ id, userId }) {
  const result = await prisma.notification.updateMany({
    where: { id, userId },
    data: { readAt: new Date() },
  });
  return result.count;
}

async function markAllRead({ userId }) {
  const result = await prisma.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });
  return result.count;
}

async function usersByIds(ids) {
  return prisma.user.findMany({ where: { id: { in: [...ids] } }, ...RECIPIENT_SELECT });
}

async function programRoleUsers(role, programId) {
  return prisma.user.findMany({ where: { role, programId }, ...RECIPIENT_SELECT });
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
    return prisma.user.findMany({ where: { role: ROLES.ADMIN }, ...RECIPIENT_SELECT });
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

/**
 * Dispatch one syllabus lifecycle event: creates in-app notifications, pushes
 * them to the recipients' live SSE streams, and queues a single email sent
 * through the actor's Gmail. Fire-and-forget by contract — it never throws
 * into the workflow; failures are logged only.
 */
async function notifySyllabusEvent({ type, syllabusId, actorId, note }) {
  try {
    const [syllabus, actor] = await Promise.all([
      prisma.syllabus.findUnique({
        where: { id: syllabusId },
        select: {
          id: true,
          semester: true,
          academicYear: true,
          creatorId: true,
          courses: { select: { courseCode: true, title: true } },
          instructors: { select: { id: true } },
          curriculum: { select: { programId: true } },
        },
      }),
      prisma.user.findUnique({ where: { id: actorId }, select: { name: true } }),
    ]);
    if (!syllabus || !actor) return;

    const recipients = (await resolveRecipients(type, syllabus)).filter(
      (u) => u.id !== actorId,
    );
    if (recipients.length === 0) return;

    const { title, body } = buildNotificationContent(type, {
      actorName: actor.name,
      syllabus,
      note,
    });

    const created = [];
    for (const recipient of recipients) {
      const row = await prisma.notification.create({
        data: {
          userId: recipient.id,
          type,
          title,
          body,
          syllabusId,
          actorId,
        },
      });
      sseHub.pushToUser(recipient.id, { type: "notification", payload: row });
      created.push(row);
    }

    const frontendUrl = (process.env.FRONTEND_URL || "")
      .split(",")[0]
      .trim();
    await enqueueEmail({
      actorUserId: actorId,
      to: recipients.map((u) => u.email),
      subject: title,
      body: buildEmailText({ title, body, frontendUrl }),
    });
  } catch (err) {
    console.error("[notifications] dispatch failed:", err?.message);
  }
}

module.exports = {
  listNotifications,
  markRead,
  markAllRead,
  notifySyllabusEvent,
};
