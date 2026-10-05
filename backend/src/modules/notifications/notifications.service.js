"use strict";

// Read/write API over a user's own notification feed. Event dispatch lives in
// syllabus-event.dispatcher.js, not here.

const { prisma } = require("../../shared/lib/db");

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
        courseId: true,
        curriculumId: true,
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

module.exports = { listNotifications, markRead, markAllRead };
