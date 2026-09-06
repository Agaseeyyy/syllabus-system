class AppError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;

    // Capture the stack trace to locate the error origin.
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = { AppError };
