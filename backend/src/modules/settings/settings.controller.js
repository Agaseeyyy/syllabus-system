const settingsService = require("./settings.service");
const { recordAudit, AUDIT_ACTIONS } = require("../admin/audit.service");

async function getSettings(req, res, next) {
  try {
    const settings = await settingsService.get();
    res.json(settings);
  } catch (err) {
    next(err);
  }
}

async function updateSettings(req, res, next) {
  try {
    const { academicYear, semester, termWeeks } = req.body;
    const settings = await settingsService.update({ academicYear, semester, termWeeks });
    recordAudit({
      actorId: req.user.id,
      action: AUDIT_ACTIONS.SETTINGS_UPDATED,
      entityType: "system_settings",
      entityId: "default",
      metadata: { academicYear, semester, termWeeks },
      ip: req.ip,
    });
    res.json({ message: "Settings updated", resources: settings });
  } catch (err) {
    next(err);
  }
}

module.exports = { getSettings, updateSettings };
