const { AppError } = require("../../utils/app-error.utils");
const aiService = require("./ai.service");

async function generateSyllabusSuggestion(req, res, next) {
  try {
    console.log("req.body", req.body);
    const { withBookLookup = false, ...rest } = req.body ?? {};
    const result = await aiService.generateSyllabusSuggestion({
      ...rest,
      withBookLookup: Boolean(withBookLookup),
    });

    res.status(200).json(result);
  } catch (error) {
    if (
      error.name === "AI_RetryError" ||
      error.name === "AI_APICallError" ||
      error.statusCode === 429
    ) {
      throw new AppError(
        "AI quota exceeded. Retry after about 30–60 seconds.",
        429,
      );
    }
    console.error(error);
    next(error);
  }
}

module.exports = {
  generateSyllabusSuggestion,
};
