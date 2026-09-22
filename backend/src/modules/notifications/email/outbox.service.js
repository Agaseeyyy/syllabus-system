"use strict";

const cron = require("node-cron");
const { prisma } = require("../../../shared/lib/db");
const { getFreshGmailToken } = require("./gmail-token.service");
const { sendGmailText } = require("./gmail-transport.service");

const MAX_ATTEMPTS = 3;
const LAST_ERROR_MAX_LEN = 500;
const DRAIN_LIMIT = 5;

let draining = false;

/**
 * Queue one email for sending with the actor's Gmail token. Returns the
 * outbox row; an empty recipient list enqueues nothing.
 */
async function enqueueEmail({ actorUserId, to, subject, body }) {
  if (!to || to.length === 0) return null;

  const row = await prisma.emailOutbox.create({
    data: { actorUserId, to, subject, body },
  });

  setImmediate(() => {
    drainEmailOutbox().catch((err) =>
      console.error("[email-outbox] inline drain failed:", err?.message),
    );
  });

  return row;
}

async function processEmail(row) {
  const attempts = row.attempts + 1;
  const markAttempt = (data) =>
    prisma.emailOutbox.update({ where: { id: row.id }, data: { attempts, ...data } });

  const token = await getFreshGmailToken(row.actorUserId);
  if (!token) {
    // Keep the row queued while attempts remain: the actor may grant the
    // gmail.send scope before the next cron tick and the mail still goes out.
    await markAttempt(
      attempts >= MAX_ATTEMPTS
        ? { status: "FAILED", lastError: "no Google token with gmail.send consent" }
        : {},
    );
    return;
  }

  const actor = await prisma.user.findUnique({
    where: { id: row.actorUserId },
    select: { name: true, email: true },
  });
  if (!actor) {
    await markAttempt({ status: "SKIPPED", lastError: "actor user no longer exists" });
    return;
  }

  try {
    await sendGmailText({
      fromName: actor.name || actor.email,
      fromEmail: actor.email,
      accessToken: token,
      to: row.to,
      subject: row.subject,
      text: row.body,
    });
    await markAttempt({ status: "SENT", sentAt: new Date(), lastError: null });
  } catch (err) {
    await markAttempt({
      status: attempts >= MAX_ATTEMPTS ? "FAILED" : "PENDING",
      lastError: String(err?.message ?? err).slice(0, LAST_ERROR_MAX_LEN),
    });
  }
}

async function drainEmailOutbox({ limit = DRAIN_LIMIT } = {}) {
  if (draining) return;
  draining = true;
  try {
    const rows = await prisma.emailOutbox.findMany({
      where: {
        status: { in: ["PENDING", "FAILED"] },
        attempts: { lt: MAX_ATTEMPTS },
      },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
    for (const row of rows) {
      try {
        await processEmail(row);
      } catch (err) {
        console.error(`[email-outbox] row ${row.id} processing failed:`, err?.message);
      }
    }
  } finally {
    draining = false;
  }
}

/**
 * Boot hook — the inline drain after enqueue is best effort; cron guarantees
 * queued mail is retried across process restarts.
 */
function startNotificationOutboxJob() {
  cron.schedule("* * * * *", () => {
    drainEmailOutbox().catch((err) =>
      console.error("[email-outbox] cron drain failed:", err?.message),
    );
  });
}

module.exports = { enqueueEmail, drainEmailOutbox, startNotificationOutboxJob };
