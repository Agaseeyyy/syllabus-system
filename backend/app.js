const express = require("express");
const path = require("path");
const cookieParser = require("cookie-parser");
const logger = require("morgan");
const cors = require("cors");

const indexRouter = require("./src/routes/index");
const {
  betterAuthMiddleware,
  getAuth,
  isAuthenticated,
} = require("./src/middlewares/auth.middleware");
const errorHandler = require("./src/middlewares/error.middleware");
const { startBookSyncJob } = require("./src/modules/book-sync/jobs/book-sync.job");

const app = express();

// Middleware
app.use(
  cors({
    origin: process.env.FRONTEND_URL,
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
