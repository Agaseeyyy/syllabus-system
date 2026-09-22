"use strict";

// Orchestrates one syllabus lifecycle event end to end: resolve recipients,
// persist in-app notifications, push them over SSE, queue the email. Owns no
// policy itself — the matrix lives in recipient-resolver, the copy in
// email/templates, delivery retry in email/outbox.

const { prisma } = require("../../shared/lib/db");
const sseHub = require("./sse-hub");
const { resolveRecipients } = require("./recipient-resolver");
const { buildNotificationContent, buildEmailText } = require("./email/templates");
const { enqueueEmail } = require("./email/outbox.service");

const SYLLABUS_SELECT = {
  id: true,
  semester: true,
  academicYear: true,
  creatorId: true,
  courses: { select: { courseCode: true, title: true } },
  instructors: { select: { id: true } },
  curriculum: { select: { programId: true } },
};

/**
 * Dispatch one syllabus lifecycle event: creates in-app notifications, pushes
 * them to the recipients' live SSE streams, and queues a single email sent
 * through the actor's Gmail. Fire-and-forget by contract — it never throws
 * into the workflow; failures are logged only.
 */
async function notifySyllabusEvent({ type, syllabusId, actorId, note }) {
  try {
    const [syllabus, actor] = await Promise.all([
      prisma.syllabus.findUnique({ where: { id: syllabusId }, select: SYLLABUS_SELECT }),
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

module.exports = { notifySyllabusEvent };
