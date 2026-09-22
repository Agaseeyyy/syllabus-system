"use strict";

const notificationsService = require("./notifications.service");
const sseHub = require("./sse-hub");

async function listNotifications(req, res, next) {
  try {
    const result = await notificationsService.listNotifications({
      userId: req.user.id,
      limit: req.query.limit,
      offset: req.query.offset,
    });

    res.json({
      message: "Notifications retrieved successfully",
      resources: result,
    });
  } catch (err) {
    next(err);
  }
}

async function markRead(req, res, next) {
  try {
    const updated = await notificationsService.markRead({
      id: req.params.id,
      userId: req.user.id,
    });

    res.json({
      message: "Notification updated successfully",
      resources: { updated },
    });
  } catch (err) {
    next(err);
  }
}

async function markAllRead(req, res, next) {
  try {
    const updated = await notificationsService.markAllRead({ userId: req.user.id });

    res.json({
      message: "Notifications updated successfully",
      resources: { updated },
    });
  } catch (err) {
    next(err);
  }
}

function streamNotifications(req, res) {
  sseHub.subscribe(req, res);
}

module.exports = { listNotifications, markRead, markAllRead, streamNotifications };
