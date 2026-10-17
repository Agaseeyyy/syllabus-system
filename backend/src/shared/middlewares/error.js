function errorHandler(err, req, res, _next) {
  if (err?.name === "ZodError" || err?.name === "ZodValidationError") {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: err.issues || err.errors || [],
    });
  }

  const status = err.status || 500;
  if (status >= 500)
    console.error(
      `[error] ${req.method} ${req.originalUrl} -> ${status}:`,
      err.stack || err.message,
    );
  const message = status >= 500 && err.expose !== true ? "Internal Server Error" : err.message || "Internal Server Error";
  return res
    .status(status)
    .json({ success: false, message, ...(err.data ? { data: err.data } : {}) });
}

module.exports = errorHandler;
