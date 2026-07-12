const { z } = require("zod");
const { AppError } = require("../../utils/app-error.utils");
const { DEFAULT_MAX_RESULTS, MAX_MAX_RESULTS } = require("./bookLookup.constants");
const { searchBooks: searchSvc, getBookById: getSvc } = require("./bookLookup.service");

/**
 * Thin HTTP controller for book-lookup routes.
 * Only parses input — the actual search logic lives in bookLookup.service (Chunk 2).
 */

/**
 * POST /api/v1/book-lookup/search
 * Body: { query: string, maxResults?: number }
 */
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

/**
 * GET /api/v1/book-lookup/:id
 * Returns a single book by its database ID (placeholder).
 */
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

/**
 * GET /api/v1/book-lookup/healthz
 * Simple health check.
 */
async function healthz(_req, res, _next) {
  res.status(200).json({ ok: true, status: "healthy" });
}

module.exports = {
  searchBooks,
  getBookById,
  healthz,
};