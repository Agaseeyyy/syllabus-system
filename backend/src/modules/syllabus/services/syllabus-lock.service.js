const { prisma } = require("../../../shared/lib/db");
const { AppError } = require("../../../shared/utils/AppError");
const { ROLES } = require("../../../shared/constants/roles");
const { assertSyllabusEditor } = require("../syllabus.service");

// Map of active SSE client connections per syllabusId
// syllabusId -> Set<Response>
const sseClients = new Map();

// Map of active field-level locks per syllabusId
// syllabusId -> Map<fieldKey, { userId, userName, expiresAt }>
const fieldLocks = new Map();

const LOCK_TTL_MS = 45 * 1000; // 45 seconds lease

async function assertLockEditor(syllabus, userId, role) {
  if (role === ROLES.STAFF && syllabus.status === "APPROVED" && syllabus.archived !== true) return;
  await assertSyllabusEditor(syllabus, userId);
}

function addSseClient(syllabusId, res) {
  if (!sseClients.has(syllabusId)) {
    sseClients.set(syllabusId, new Set());
  }
  sseClients.get(syllabusId).add(res);
}

function removeSseClient(syllabusId, res) {
  const clients = sseClients.get(syllabusId);
  if (clients) {
    clients.delete(res);
    if (clients.size === 0) {
      sseClients.delete(syllabusId);
    }
  }
}

function broadcastToSyllabus(syllabusId, type, payload = {}) {
  const clients = sseClients.get(syllabusId);
  if (!clients || clients.size === 0) return;

  const data = JSON.stringify({ type, ...payload });
  const message = `data: ${data}\n\n`;

  for (const client of clients) {
    try {
      client.write(message);
    } catch (_) {
      removeSseClient(syllabusId, client);
    }
  }
}

/**
 * Clean up expired field locks and return active ones for a syllabus.
 */
function getActiveFieldLocks(syllabusId) {
  const map = fieldLocks.get(syllabusId);
  if (!map) return {};

  const now = Date.now();
  const active = {};
  for (const [key, lock] of map.entries()) {
    if (lock.expiresAt > now) {
      active[key] = lock;
    } else {
      map.delete(key);
    }
  }
  if (map.size === 0) fieldLocks.delete(syllabusId);
  return active;
}

/**
 * Acquire or renew a lock on a specific syllabus field/section.
 */
async function acquireOrRenewFieldLock({ syllabusId, fieldKey, userId, userName, role }) {
  if (!syllabusId || !fieldKey || !userId) {
    throw new AppError("syllabusId, fieldKey, and userId are required.", 400);
  }
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
    select: {
      creatorId: true,
      status: true,
      archived: true,
      courseId: true,
      curriculumId: true,
      instructors: { select: { id: true } },
    },
  });
  if (!syllabus) throw new AppError("Syllabus not found.", 404);
  await assertLockEditor(syllabus, userId, role);

  if (!fieldLocks.has(syllabusId)) {
    fieldLocks.set(syllabusId, new Map());
  }
  const map = fieldLocks.get(syllabusId);
  const now = Date.now();
  const existing = map.get(fieldKey);

  if (existing && existing.expiresAt > now && existing.userId !== userId) {
    return {
      acquired: false,
      lockedBy: existing,
    };
  }

  const lock = {
    userId,
    userName: userName || "Another instructor",
    expiresAt: now + LOCK_TTL_MS,
  };
  map.set(fieldKey, lock);

  broadcastToSyllabus(syllabusId, "FIELD_LOCK_CHANGED", {
    fieldKey,
    isLocked: true,
    lockedBy: lock,
  });

  return {
    acquired: true,
    expiresAt: lock.expiresAt,
  };
}

/**
 * Release a specific field lock if owned by the user.
 */
function releaseFieldLock({ syllabusId, fieldKey, userId }) {
  const map = fieldLocks.get(syllabusId);
  if (!map) return { released: true };

  const existing = map.get(fieldKey);
  if (existing && existing.userId === userId) {
    map.delete(fieldKey);
    if (map.size === 0) fieldLocks.delete(syllabusId);

    broadcastToSyllabus(syllabusId, "FIELD_LOCK_CHANGED", {
      fieldKey,
      isLocked: false,
      lockedBy: null,
    });
  }

  return { released: true };
}

/**
 * Release all field locks owned by a user across a syllabus (e.g. on disconnect).
 */
function releaseAllUserFieldLocks({ syllabusId, userId }) {
  const map = fieldLocks.get(syllabusId);
  if (!map) return;

  for (const [key, lock] of map.entries()) {
    if (lock.userId === userId) {
      map.delete(key);
      broadcastToSyllabus(syllabusId, "FIELD_LOCK_CHANGED", {
        fieldKey: key,
        isLocked: false,
        lockedBy: null,
      });
    }
  }
  if (map.size === 0) fieldLocks.delete(syllabusId);
}

/**
 * Verify whether a user can save edits to a specific field.
 */
function verifyFieldLockForSave({ syllabusId, fieldKey, userId }) {
  const map = fieldLocks.get(syllabusId);
  if (!map) return;

  const now = Date.now();
  const existing = map.get(fieldKey);
  if (existing && existing.expiresAt > now && existing.userId !== userId) {
    const editor = existing.userName || "another instructor";
    throw new AppError(
      `${editor} is currently editing this section. Please wait until they finish.`,
      423,
    );
  }
}

// -------------------------------------------------------------
// Document-level fallback lock (retained for backward compat)
// -------------------------------------------------------------

async function acquireOrRenewLock({ syllabusId, userId, userName, role }) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
    select: {
      id: true,
      creatorId: true,
      status: true,
      archived: true,
      courseId: true,
      curriculumId: true,
      instructors: { select: { id: true } },
      editLockUserId: true,
      editLockUserName: true,
      editLockExpiresAt: true,
    },
  });
  if (!syllabus) throw new AppError("Syllabus not found.", 404);
  await assertLockEditor(syllabus, userId, role);

  const now = new Date();
  if (syllabus.editLockExpiresAt && syllabus.editLockExpiresAt > now && syllabus.editLockUserId !== userId) {
    return {
      acquired: false,
      lockedBy: {
        userId: syllabus.editLockUserId,
        userName: syllabus.editLockUserName,
        expiresAt: syllabus.editLockExpiresAt,
      },
    };
  }

  const expiresAt = new Date(Date.now() + LOCK_TTL_MS);
  const updated = await prisma.syllabus.update({
    where: { id: syllabusId },
    data: { editLockUserId: userId, editLockUserName: userName, editLockExpiresAt: expiresAt },
    select: { editLockUserId: true, editLockUserName: true, editLockExpiresAt: true },
  });

  broadcastToSyllabus(syllabusId, "LOCK_CHANGED", {
    isLocked: true,
    lockedBy: updated,
  });

  return { acquired: true, expiresAt: updated.editLockExpiresAt };
}

async function releaseLock({ syllabusId, userId }) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
    select: { id: true, editLockUserId: true },
  });
  if (!syllabus) return { released: true };

  if (syllabus.editLockUserId === userId) {
    await prisma.syllabus.update({
      where: { id: syllabusId },
      data: { editLockUserId: null, editLockUserName: null, editLockExpiresAt: null },
    });
    broadcastToSyllabus(syllabusId, "LOCK_CHANGED", { isLocked: false, lockedBy: null });
  }
  return { released: true };
}

async function verifyLockForSave({ syllabusId, userId }) {
  const syllabus = await prisma.syllabus.findUnique({
    where: { id: syllabusId },
    select: { editLockUserId: true, editLockUserName: true, editLockExpiresAt: true },
  });
  if (!syllabus) return;

  const now = new Date();
  if (syllabus.editLockExpiresAt && syllabus.editLockExpiresAt > now && syllabus.editLockUserId !== userId) {
    const editor = syllabus.editLockUserName || "another instructor";
    throw new AppError(
      `${editor} is currently editing this syllabus. Please wait until they finish.`,
      423,
    );
  }
}

/**
 * Handle incoming SSE connection for real-time field-level updates & lock events.
 */
async function subscribeSse(req, res) {
  const { id: syllabusId } = req.params;

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });

  res.flushHeaders?.();

  // Send initial active field locks
  const activeLocks = getActiveFieldLocks(syllabusId);
  res.write(`data: ${JSON.stringify({ type: "INITIAL_FIELD_LOCKS", locks: activeLocks })}\n\n`);

  addSseClient(syllabusId, res);

  const pingTimer = setInterval(() => {
    try {
      res.write(": keepalive\n\n");
    } catch (_) {
      clearInterval(pingTimer);
      removeSseClient(syllabusId, res);
    }
  }, 25000);

  req.on("close", () => {
    clearInterval(pingTimer);
    removeSseClient(syllabusId, res);
    if (req.user?.id) {
      releaseAllUserFieldLocks({ syllabusId, userId: req.user.id });
    }
  });
}

module.exports = {
  acquireOrRenewFieldLock,
  releaseFieldLock,
  verifyFieldLockForSave,
  acquireOrRenewLock,
  releaseLock,
  verifyLockForSave,
  broadcastToSyllabus,
  subscribeSse,
};
