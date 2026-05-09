const aiService = require("../service/ai.service");

async function generateSyllabusSuggestion(req, res, next) {
  try {
    const { courseId, courseDescription } = req.body;
    const result = await aiService.generateSyllabusSuggestion({
      courseId,
      courseDescription,
    });
    res.json(result);
  } catch (error) {
    console.error(error);
    next(error);
  }
}

module.exports = {
  generateSyllabusSuggestion,
};
