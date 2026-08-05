function errorHandler(err, req, res, _next) {
  if (err?.name === "ZodError" || err?.name === "ZodValidationError") {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: err.issues || err.errors || [],
    });
  }

  const status = err.status || 500;

  return res.status(status).json({
    success: false,
    message: err.message || "Internal Server Error",
  });
}

module.exports = errorHandler;
