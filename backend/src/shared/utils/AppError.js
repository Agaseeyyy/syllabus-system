class AppError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;

    // Captures the stack trace so you know exactly where the error happened
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = { AppError };
