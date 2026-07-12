const { z } = require("zod");
const { AppError } = require("../../../utils/app-error.utils");
const { DEFAULT_MAX_RESULTS, MAX_MAX_RESULTS } = require("../utils/constants");
const { searchBooks: searchSvc, getBookById: getSvc } = require("../services/bookLookup.service");


async function searchBooks(req, res, next) {
  try {
    const schema = z.object({
      query: z.string().min(1, "query must not be empty"),
      maxResults: z
        .number()
        .int()
        .min(1)
        .max(MAX_MAX_RESULTS)
        .optional()
        .default(DEFAULT_MAX_RESULTS),
    });

    const { query, maxResults } = schema.parse(req.body);

    const books = await searchSvc({ query, limit: maxResults });

    res.status(200).json({
      ok: true,
      query,
      maxResults,
      books,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return next(new AppError(error.errors[0]?.message ?? "Invalid request body", 400));
    }
    console.error("searchBooks error:", error);
    next(error);
  }
}


async function getBookById(req, res, next) {
  try {
    const schema = z.object({
      id: z.string().min(1, "id is required"),
    });

    const { id } = schema.parse({ id: req.params.id });

    const book = await getSvc(id);

    res.status(200).json({
      ok: true,
      id,
      book,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return next(new AppError(error.errors[0]?.message ?? "Invalid book ID", 400));
    }
    console.error("getBookById error:", error);
    next(error);
  }
}


async function healthz(_req, res, _next) {
  res.status(200).json({ ok: true, status: "healthy" });
}

module.exports = {
  searchBooks,
  getBookById,
  healthz,
};