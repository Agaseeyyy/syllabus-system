"use strict";

// Per-user SSE registry for in-app notifications, mirroring the connection
// shape of syllabus/services/syllabus-lock.service.js. In-memory and
// single-process: a notification created anywhere in this process reaches the
// recipient's open tabs; clients refetch their feed on reconnect.

// userId -> Set<Response>
const userClients = new Map();

const KEEPALIVE_INTERVAL_MS = 25 * 1000;

function addClient(userId, res) {
  if (!userClients.has(userId)) {
    userClients.set(userId, new Set());
  }
  userClients.get(userId).add(res);
}

function removeClient(userId, res) {
  const clients = userClients.get(userId);
  if (!clients) return;
  clients.delete(res);
  if (clients.size === 0) {
    userClients.delete(userId);
  }
}

function pushToUser(userId, payload) {
  const clients = userClients.get(userId);
  if (!clients || clients.size === 0) return;

  const message = `data: ${JSON.stringify(payload)}\n\n`;
  for (const client of clients) {
    try {
      client.write(message);
    } catch (_) {
      removeClient(userId, client);
    }
  }
}

/**
 * Handle an authenticated GET /notifications/stream connection.
 */
function subscribe(req, res) {
  const userId = req.user.id;

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders?.();
  res.write(`: connected\n\n`);

  addClient(userId, res);

  const pingTimer = setInterval(() => {
    try {
      res.write(": keepalive\n\n");
    } catch (_) {
      clearInterval(pingTimer);
      removeClient(userId, res);
    }
  }, KEEPALIVE_INTERVAL_MS);

  req.on("close", () => {
    clearInterval(pingTimer);
    removeClient(userId, res);
  });
}

module.exports = { subscribe, pushToUser };
