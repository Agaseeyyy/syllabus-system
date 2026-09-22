const { Router } = require("express");
const notificationsController = require("./notifications.controller");

const router = Router();

router.get("/stream", notificationsController.streamNotifications);
router.get("/", notificationsController.listNotifications);
router.post("/read-all", notificationsController.markAllRead);
router.post("/:id/read", notificationsController.markRead);

module.exports = router;
