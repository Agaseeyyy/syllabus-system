function errorHandler(err, req, res, next) {
  if (err?.name === "ZodError" || err?.name === "ZodValidationError") {
    return res.status(400).json({
      message: "Validation failed",
      errors: err.issues || err.errors || [],
      ...(process.env.NODE_ENV !== "production" && { stack: err.stack }),
    });
  }

  const status = err.status || 500;

  return res.status(status).json({
    message: err.message || "Internal Server Error",
    ...(process.env.NODE_ENV !== "production" && { stack: err.stack }),
  });
}

module.exports = errorHandler;
