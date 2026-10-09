"use strict";

// Dispatches the courses-module assignment-request events, beside the
// course-assigned dispatcher: recipients are derived from the placement (the roster
// instructors for a self-join, the program's chairs for an invite), and the
// resolution reaches both the person who asked and the instructor who was added.
// Delivery mechanics are identical to course-assigned.dispatcher.js — one
// in-app row per recipient pushed over SSE, then one email batch through the
// actor's Gmail. Fire-and-forget by contract: never throws into the caller.

const { prisma } = require("../../shared/lib/db");
const { NotificationType } = require("../../shared/lib/db/generated/prisma");
const sseHub = require("./sse-hub");
const {
  buildCourseAssignedContent,
  buildAssignmentRequestedContent,
  buildAssignmentResolvedContent,
  buildEmailText,
} = require("./email/templates");
const { enqueueEmail } = require("./email/outbox.service");

async function deliver({ actorUserId, recipients, type, title, body }) {
  for (const recipient of recipients) {
    const row = await prisma.notification.create({
      data: { userId: recipient.id, type, title, body },
    });
    sseHub.pushToUser(recipient.id, { type: "notification", payload: row });
  }

  const frontendUrl = (process.env.FRONTEND_URL || "").split(",")[0].trim();
  await enqueueEmail({
    actorUserId,
    to: recipients.map((u) => u.email),
    subject: title,
    body: buildEmailText({ title, body, frontendUrl }),
  });
}

async function recipientsByIds(ids, excludeId) {
  const wanted = new Set((ids || []).filter((id) => id && id !== excludeId));
  if (wanted.size === 0) return [];
  return prisma.user.findMany({
    where: { id: { in: [...wanted] } },
    select: { id: true, email: true },
  });
}

/**
 * Tell the people who must decide a new assignment request: the placement's
 * roster instructors for a self-join, or the program's chairs for an invite.
 * The requester never approves their own join, so they are filtered out.
 */
async function notifyAssignmentRequested({
  requesterUserId,
  recipientUserIds,
  kind,
  courseLabel,
  placementName,
}) {
  try {
    if (!requesterUserId || !courseLabel) return;

    const recipients = await recipientsByIds(recipientUserIds, requesterUserId);
    if (recipients.length === 0) return;

    const actor = await prisma.user.findUnique({
      where: { id: requesterUserId },
      select: { name: true },
    });
    if (!actor) return;

    const { title, body } = buildAssignmentRequestedContent({
      actorName: actor.name,
      kind,
      courseLabel,
      placementName,
    });

    await deliver({
      actorUserId: requesterUserId,
      recipients,
      type: NotificationType.ASSIGNMENT_APPROVAL_REQUESTED,
      title,
      body,
    });
  } catch (err) {
    console.error("[notifications] assignment-requested dispatch failed:", err?.message);
  }
}

/**
 * Announce that a request was resolved. The target is only notified on approval
 * (a rejected request adds nothing to their roster) with COURSE_ASSIGNED, the
 * same event a direct assignment raises, so the freshly added instructor learns
 * they can start authoring. The requester always learns the outcome.
 */
async function notifyAssignmentResolved({
  resolverUserId,
  targetUserId,
  requesterUserId,
  approved,
  kind,
  courseLabel,
  placementName,
  semester,
}) {
  try {
    if (!resolverUserId || !courseLabel) return;

    const actor = await prisma.user.findUnique({
      where: { id: resolverUserId },
      select: { name: true },
    });
    if (!actor) return;

    // A self-join has requester === target; notify that person once.
    const samePerson = requesterUserId && requesterUserId === targetUserId;

    if (approved && targetUserId) {
      const [target] = await prisma.user.findMany({
        where: { id: targetUserId },
        select: { id: true, email: true },
      });
      if (target) {
        const { title, body } = buildCourseAssignedContent({
          actorName: actor.name,
          courseLabel,
          curriculumName: placementName,
          semester,
        });
        await deliver({
          actorUserId: resolverUserId,
          recipients: [target],
          type: NotificationType.COURSE_ASSIGNED,
          title,
          body,
        });
      }
    }

    if (!samePerson && requesterUserId) {
      const [requester] = await prisma.user.findMany({
        where: { id: requesterUserId },
        select: { id: true, email: true },
      });
      if (requester) {
        const { title, body } = buildAssignmentResolvedContent({
          actorName: actor.name,
          approved,
          kind,
          courseLabel,
          placementName,
        });
        await deliver({
          actorUserId: resolverUserId,
          recipients: [requester],
          type: NotificationType.ASSIGNMENT_REQUEST_RESOLVED,
          title,
          body,
        });
      }
    }
  } catch (err) {
    console.error("[notifications] assignment-resolved dispatch failed:", err?.message);
  }
}

module.exports = { notifyAssignmentRequested, notifyAssignmentResolved };
