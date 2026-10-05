"use strict";

// Dispatches the courses-module approval events. Kept separate from
// syllabus-event.dispatcher.js: recipients are derived from the entity, not
// the syllabus matrix — a pending submission reaches the program's PCs
// (admins when there is no curriculum to resolve a program from), and an
// approval reaches the entity's creator.

const { prisma } = require("../../shared/lib/db");
const { NotificationType } = require("../../shared/lib/db/generated/prisma");
const { ROLES } = require("../../shared/constants/roles");
const sseHub = require("./sse-hub");
const {
  buildApprovalPendingContent,
  buildApprovalDecidedContent,
  buildEmailText,
} = require("./email/templates");
const { enqueueEmail } = require("./email/outbox.service");
const { programRoleUsers, adminUsers } = require("./recipient-resolver");

const PENDING_TYPE = {
  course: NotificationType.COURSE_PENDING_APPROVAL,
  curriculum: NotificationType.CURRICULUM_PENDING_APPROVAL,
};

const APPROVED_TYPE = {
  course: NotificationType.COURSE_APPROVED,
  curriculum: NotificationType.CURRICULUM_APPROVED,
};

// Shared delivery mechanics, identical to course-assigned.dispatcher.js:
// one in-app row per recipient pushed over SSE, then one email batch through
// the actor's Gmail. `links` carries the entity ids the frontend needs to
// route a click to the exact catalog entry the notification is about.
async function deliver({ actorUserId, recipients, type, title, body, links }) {
  for (const recipient of recipients) {
    const row = await prisma.notification.create({
      data: { userId: recipient.id, type, title, body, ...links },
    });
    sseHub.pushToUser(recipient.id, { type: "notification", payload: row });
  }

  const frontendUrl = (process.env.FRONTEND_URL || "")
    .split(",")[0]
    .trim();
  await enqueueEmail({
    actorUserId,
    to: recipients.map((u) => u.email),
    subject: title,
    body: buildEmailText({ title, body, frontendUrl }),
  });
}

/**
 * Tell the program's chairs a new course or curriculum awaits their approval.
 * `curriculumId` is the created course's first placement or the curriculum
 * itself; without a resolvable program, admins review instead. Fire-and-forget
 * by contract — never throws into the caller; failures are logged only.
 */
async function notifyApprovalPending({ kind, actorUserId, entityLabel, curriculumId, entityId }) {
  try {
    const type = PENDING_TYPE[kind];
    if (!type || !actorUserId || !entityLabel) return;

    let recipients = [];
    if (curriculumId) {
      const curriculum = await prisma.curriculum.findUnique({
        where: { id: curriculumId },
        select: { programId: true },
      });
      if (curriculum?.programId) {
        recipients = await programRoleUsers(ROLES.PC, curriculum.programId);
      }
    }
    if (recipients.length === 0) recipients = await adminUsers();
    recipients = recipients.filter((u) => u.id !== actorUserId);
    if (recipients.length === 0) return;

    const actor = await prisma.user.findUnique({
      where: { id: actorUserId },
      select: { name: true },
    });
    if (!actor) return;

    const { title, body } = buildApprovalPendingContent({
      actorName: actor.name,
      kind,
      entityLabel,
    });

    await deliver({
      actorUserId,
      recipients,
      type,
      title,
      body,
      links: entityLinks(kind, entityId),
    });
  } catch (err) {
    console.error("[notifications] approval-pending dispatch failed:", err?.message);
  }
}

/**
 * Tell the creator their pending course or curriculum was approved. The
 * creator is a single recipient; an approval made by the creator themself (an
 * admin's own submission) notifies nobody. Fire-and-forget by contract —
 * never throws into the caller; failures are logged only.
 */
async function notifyApprovalDecided({ kind, actorUserId, creatorUserId, entityLabel, entityId }) {
  try {
    const type = APPROVED_TYPE[kind];
    if (!type || !actorUserId || !creatorUserId) return;
    if (creatorUserId === actorUserId) return;

    const [actor, creator] = await Promise.all([
      prisma.user.findUnique({ where: { id: actorUserId }, select: { name: true } }),
      prisma.user.findUnique({
        where: { id: creatorUserId },
        select: { id: true, email: true },
      }),
    ]);
    if (!actor || !creator) return;

    const { title, body } = buildApprovalDecidedContent({
      actorName: actor.name,
      kind,
      entityLabel,
    });

    await deliver({
      actorUserId,
      recipients: [creator],
      type,
      title,
      body,
      links: entityLinks(kind, entityId),
    });
  } catch (err) {
    console.error("[notifications] approval-decided dispatch failed:", err?.message);
  }
}

// The notification's click target: the entity the approval is about, keyed by
// kind so the frontend lands on the matching catalog.
function entityLinks(kind, entityId) {
  if (!entityId) return {};
  return kind === "course" ? { courseId: entityId } : { curriculumId: entityId };
}

module.exports = { notifyApprovalPending, notifyApprovalDecided };
