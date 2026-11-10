const { z } = require("zod");
const { AppError } = require("../../shared/utils/AppError");
const { DEFAULT_MAX_RESULTS, MAX_MAX_RESULTS } = require("./utils/constants");
const { searchBooks: searchSvc, getBookById: getSvc } = require("./book-lookup.service");


async function searchBooks(req, res, next) {
  try {
    const schema = z.object({
      query: z.string().min(1, "Query must not be empty."),
      maxResults: z
        .number()
        .int()
        .min(1)
        .max(MAX_MAX_RESULTS)
        .optional()
        .default(DEFAULT_MAX_RESULTS),
      // Optional catalog filter. Omitted means every source.
      sourceTags: z.array(z.enum(["CSPC_LIBRARY", "OPEN_ALEX", "OAPEN"])).min(1).optional(),
    });

    const { query, maxResults, sourceTags } = schema.parse(req.body);

    const books = await searchSvc({ query, limit: maxResults, sourceTags });

    res.status(200).json({
      ok: true,
      query,
      maxResults,
      books,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return next(new AppError(error.errors[0]?.message ?? "Invalid request body.", 400));
    }
    console.error("searchBooks error:", error);
    next(error);
  }
}


async function getBookById(req, res, next) {
  try {
    const schema = z.object({
      id: z.string().min(1, "ID is required."),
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
      return next(new AppError(error.errors[0]?.message ?? "Invalid book ID.", 400));
    }
    console.error("getBookById error:", error);
    next(error);
  }
}


async function healthz(_req, res) {
  res.status(200).json({ ok: true, status: "healthy" });
}

module.exports = {
  searchBooks,
  getBookById,
  healthz,
};