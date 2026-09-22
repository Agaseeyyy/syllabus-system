"use strict";

// Dispatches the courses-module assignment event. Kept separate from
// syllabus-event.dispatcher.js: recipients arrive as explicit ids (the
// placement roster diff, not the syllabus matrix) and there is no syllabus to
// link yet — the point of the mail is that the recipient can create one.

const { prisma } = require("../../shared/lib/db");
const { NotificationType } = require("../../shared/lib/db/generated/prisma");
const sseHub = require("./sse-hub");
const { buildCourseAssignedContent, buildEmailText } = require("./email/templates");
const { enqueueEmail } = require("./email/outbox.service");

/**
 * Tell freshly assigned instructors they can start authoring the syllabus:
 * in-app rows pushed over SSE plus one email sent through the actor's Gmail.
 * Fire-and-forget by contract — never throws into the caller; failures are
 * logged only.
 */
async function notifyCourseAssigned({
  actorUserId,
  recipientUserIds,
  courseLabel,
  curriculumName,
  semester,
}) {
  try {
    const wantedIds = new Set(
      (recipientUserIds || []).filter((id) => id && id !== actorUserId),
    );
    if (wantedIds.size === 0) return;

    const [actor, recipients] = await Promise.all([
      prisma.user.findUnique({ where: { id: actorUserId }, select: { name: true } }),
      prisma.user.findMany({
        where: { id: { in: [...wantedIds] } },
        select: { id: true, email: true },
      }),
    ]);
    if (!actor || recipients.length === 0) return;

    const { title, body } = buildCourseAssignedContent({
      actorName: actor.name,
      courseLabel,
      curriculumName,
      semester,
    });

    for (const recipient of recipients) {
      const row = await prisma.notification.create({
        data: { userId: recipient.id, type: NotificationType.COURSE_ASSIGNED, title, body },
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
  } catch (err) {
    console.error("[notifications] course-assigned dispatch failed:", err?.message);
  }
}

module.exports = { notifyCourseAssigned };
