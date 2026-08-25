const settingsService = require("./settings.service");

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
    res.json({ message: "Settings updated", resources: settings });
  } catch (err) {
    next(err);
  }
}

module.exports = { getSettings, updateSettings };
