const express = require("express");
const path = require("path");
const cookieParser = require("cookie-parser");
const logger = require("morgan");
const cors = require("cors");

const indexRouter = require("./src/routes/index");
const {
  betterAuthMiddleware,
  isAuthenticated,
} = require("./src/shared/middlewares/auth");
const errorHandler = require("./src/shared/middlewares/error");
require("./src/shared/lib/log-buffer");
const { startBookSyncJob } = require("./src/modules/book-sync/book-sync.job");

const app = express();

// Middleware - allow both localhost and remote (comma-separated FRONTEND_URL)
const frontendOrigins = (process.env.FRONTEND_URL || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const allowedOrigins = [
  ...new Set([...frontendOrigins, "https://agatech.indevs.in", "http://localhost:3000"].filter(Boolean)),
];
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    credentials: true,
  }),
);
app.all("/api/auth/*splat", betterAuthMiddleware);
app.use(express.json());
app.use(logger("dev"));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));
app.use(isAuthenticated);

// View routes
app.use("/", indexRouter);

app.use(errorHandler);

// Register background jobs once at startup
startBookSyncJob();

module.exports = app;
