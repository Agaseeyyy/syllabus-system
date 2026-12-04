"use strict";

const crypto = require("node:crypto");

const PREVIEW_TTL_MS = 10 * 60 * 1000;
const MAX_PREVIEWS = 10;

const previews = new Map();

function pruneExpired(now = Date.now()) {
  for (const [token, entry] of previews.entries()) {
    if (entry.expiresAt <= now) {
      previews.delete(token);
    }
  }
}

function putPreview({
  actorId = null,
  plan,
  now = Date.now(),
  ttlMs = PREVIEW_TTL_MS,
}) {
  pruneExpired(now);

  while (previews.size >= MAX_PREVIEWS) {
    const oldestToken = previews.keys().next().value;
    if (oldestToken === undefined) break;
    previews.delete(oldestToken);
  }

  const token = crypto.randomUUID();
  const expiresAtMs = now + ttlMs;
  previews.set(token, {
    actorId: actorId ?? null,
    plan,
    expiresAt: expiresAtMs,
  });

  return {
    token,
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
}

function takePreview({ token, actorId = null, now = Date.now() }) {
  pruneExpired(now);

  const entry = previews.get(token);
  if (!entry) {
    const err = new Error("This sync preview expired. Preview the changes again.");
    err.status = 410;
    throw err;
  }

  if ((entry.actorId ?? null) !== (actorId ?? null)) {
    const err = new Error("This sync preview belongs to another user.");
    err.status = 403;
    throw err;
  }

  previews.delete(token);
  return entry.plan;
}

function resetPreviews() {
  previews.clear();
}

module.exports = {
  PREVIEW_TTL_MS,
  MAX_PREVIEWS,
  putPreview,
  takePreview,
  resetPreviews,
};
