const settingsService = require("./settings.service");
const { recordAudit, AUDIT_ACTIONS } = require("../admin");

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
    const { academicYear, semester, termWeeks, syllabusDeadlineAt, archiveOldTerm, defaultTemplateId, sharedSignatories, gradingProfiles, requirementSchedules, standardsRevision } = req.body;
    const shouldArchive = archiveOldTerm !== false;
    const { settings, archivedCount, termChanged } =
      await settingsService.updateWithTermArchive({
        academicYear,
        semester,
        termWeeks,
        syllabusDeadlineAt,
        archiveOldTerm: shouldArchive,
        defaultTemplateId, sharedSignatories, gradingProfiles, requirementSchedules, standardsRevision,
      });
    recordAudit({
      actorId: req.user.id,
      action: AUDIT_ACTIONS.SETTINGS_UPDATED,
      entityType: "system_settings",
      entityId: "default",
      metadata: {
        academicYear,
        semester,
        termWeeks,
        syllabusDeadlineAt,
        termChanged,
        archiveOldTerm: shouldArchive,
        archivedCount,
      },
      ip: req.ip,
    });
    res.json({
      message: "Settings updated",
      resources: settings,
      archivedCount,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getSettings, updateSettings };
