const express = require("express");
const path = require("path");
const cookieParser = require("cookie-parser");
const logger = require("morgan");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const indexRouter = require("./src/routes/index");
const {
  betterAuthMiddleware,
  isAuthenticated,
} = require("./src/shared/middlewares/auth");
const errorHandler = require("./src/shared/middlewares/error");
const { API_PREFIX } = require("./src/shared/constants/routes");
require("./src/shared/lib/log-buffer");
const { startBookSyncJob } = require("./src/modules/book-sync");
const { startNotificationOutboxJob } = require("./src/modules/notifications");
const { startRpaSyncJob, runInstructorSync } = require("./src/modules/sias");
const { onUserCreated } = require("./src/shared/lib/auth-events");
const { sweepStaleUsage } = require("./src/modules/ai/quota");

// A new user row may be a SIAS instructor. Run their scoped load sync once,
// right after sign-up, instead of waiting for the weekly full sync.
onUserCreated((user) => runInstructorSync({ userId: user.id }));

const app = express();

if (process.env.NODE_ENV === "production" || process.env.TRUST_PROXY) {
  app.set("trust proxy", 1);
}

app.use(helmet({ crossOriginEmbedderPolicy: false, contentSecurityPolicy: false }));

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
const isDev = process.env.NODE_ENV !== "production";
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isDev ? 10000 : 100,
  skip: (req) => {
    if (isDev) return true;
    const p = req.path || req.originalUrl || "";
    // Only rate-limit write auth operations, never session reads or GET requests
    return req.method === "GET" || p.includes("get-session") || p.includes("session");
  },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false },
  message: { success: false, message: "Too many requests, please try again later." },
});
app.all("/api/auth/*splat", authLimiter, betterAuthMiddleware);
const smallJsonParser = express.json({ limit: "200kb" });
const largeJsonParser = express.json({ limit: "5mb" });
app.use((req, res, next) => {
  const isSyllabusApi =
    req.path === `${API_PREFIX}/syllabus` ||
    req.path.startsWith(`${API_PREFIX}/syllabus/`) ||
    (req.method === "POST" && req.path === `${API_PREFIX}/ai/generate-syllabus`);
  // A department-wide SIAS capture exceeds the small parser's 200kb limit.
  const isSiasSyncApi = req.path.startsWith(`${API_PREFIX}/sias/`);
  return (isSyllabusApi || isSiasSyncApi ? largeJsonParser : smallJsonParser)(
    req,
    res,
    next,
  );
}); // file uploads use multer
app.use(logger(process.env.NODE_ENV === "production" ? "combined" : "dev"));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public"), { dotfiles: "deny", index: false, maxAge: 0 }));
app.use(isAuthenticated);

// View routes
app.use("/", indexRouter);

app.use(errorHandler);

// Register background jobs once at startup
startBookSyncJob();
startNotificationOutboxJob();
startRpaSyncJob();
// A worker that died mid-generation leaves a RUNNING row. Fail it once at
// startup so the user can submit again before the 30-minute active TTL lapses.
void sweepStaleUsage();
// Also sweep in a long-lived process: a mid-run finishUsage DB failure must
// not block a user until the next restart. Unref so it never holds the process.
const sweep = setInterval(() => void sweepStaleUsage(), 10 * 60 * 1000);
sweep.unref?.();

module.exports = app;
