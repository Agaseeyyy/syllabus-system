"use strict";

// Small bridge so the auth layer can notify feature modules without importing
// them (shared code must not depend on modules). Modules register a handler at
// app startup; auth emits after a user row is created.
const userCreatedHandlers = [];

function onUserCreated(handler) {
  if (typeof handler === "function") userCreatedHandlers.push(handler);
}

async function emitUserCreated(user) {
  for (const handler of userCreatedHandlers) {
    try {
      await handler(user);
    } catch (error) {
      console.error(
        "[auth] user-created handler failed:",
        error instanceof Error ? error.message : String(error),
      );
    }
  }
}

module.exports = { onUserCreated, emitUserCreated };
