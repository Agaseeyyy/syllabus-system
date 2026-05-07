const express = require("express");
const path = require("path");
const cookieParser = require("cookie-parser");
const logger = require("morgan");
const cors = require("cors");

const indexRouter = require("./src/routes/index");
const syllabusRouter = require("./src/routes/syllabus.router");
const templateRouter = require("./src/routes/template.router");
const repositoryRouter = require("./src/routes/repository.router");
const dashboardRouter = require("./src/routes/dashboard.route");
const coursesRouter = require("./src/routes/courses.route");

const testController = require("./src/controllers/test.controller");
const {
  betterAuthMiddleware,
  getAuth,
  isAuthenticated,
} = require("./src/middlewares/auth.middleware");
const errorHandler = require("./src/middlewares/error.middleware");

const app = express();
const apiRouter = express.Router();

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

// Register API routes
app.use("/api/v1", apiRouter);

// API routes
apiRouter.use("/syllabus", syllabusRouter);
apiRouter.use("/templates", templateRouter);
apiRouter.use("/repository", repositoryRouter);
apiRouter.use("/dashboard", dashboardRouter);
apiRouter.use("/test", testController);
apiRouter.use("/courses", coursesRouter);

// Test routes
app.get("/register-demo-account", async (req, res) => {
  try {
    const auth = await getAuth();

    await auth.api.signUpEmail({
      body: {
        name: "Demo User",
        email: "demo@example.com",
        password: "demo1234",
      },
    });

    res.json({
      success: true,
      message: "Demo account created successfully",
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: "Failed to create demo account: " + error.message,
    });
    console.error(error);
  }
});

app.post("/api/test/test-syllabus-ai", async (req, res) => {
  const { generateSyllabusSuggestion } = require("./src/service/ai.service");
  try {
    const { courseTitle, courseDescription } = req.body;

    const result = await generateSyllabusSuggestion({
      courseTitle,
      courseDescription,
    });
    res.json({ success: true, data: result });
  } catch (error) {
    console.error("AI Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.use(errorHandler);

module.exports = app;
