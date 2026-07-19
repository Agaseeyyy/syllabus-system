const { AppError } = require("../../utils/AppError");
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
    // Daily budget exhausted: won't recover until reset, so don't tell the user
    // to retry shortly — surface the reset time and a matching Retry-After.
    if (error?.retryable === false && error?.statusCode === 429) {
      if (error.resetAt) {
        res.set("Retry-After", String(Math.max(1, Math.ceil((error.resetAt - Date.now()) / 1000))));
      }
      return next(
        new AppError(
          error.message || "Daily AI generation limit reached. Please try again tomorrow.",
          429,
        ),
      );
    }

    // Transient rate limit / provider 429: retrying shortly should work.
    if (
      error?.name === "AI_RetryError" ||
      error?.name === "AI_APICallError" ||
      error?.statusCode === 429
    ) {
      res.set("Retry-After", "60");
      return next(
        new AppError("The AI service is busy right now. Please retry in about 30–60 seconds.", 429),
      );
    }

    console.error(error);
    return next(error);
  }
}

module.exports = {
  generateSyllabusSuggestion,
};
