const express = require("express");
const path = require("path");
const cookieParser = require("cookie-parser");
const logger = require("morgan");
const cors = require("cors");
const { toNodeHandler } = require("better-auth/node");

const indexRouter = require("./src/routes/index");
const syllabusRouter = require("./src/routes/syllabus.router");
const templateRouter = require("./src/routes/template.router");
const repositoryRouter = require("./src/routes/repository.router");
const auth = require("./src/config/auth");

const app = express();
const apiRouter = express.Router();

// Middleware
app.use(
  cors({
    origin: "http://localhost:3000",
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true,
  }),
);
app.all("/api/auth/*", toNodeHandler(auth));
app.use(express.json());
app.use(logger("dev"));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

// View routes
app.use("/", indexRouter);

// API routes
apiRouter.use("/syllabus", syllabusRouter);
apiRouter.use("/templates", templateRouter);
apiRouter.use("/repository", repositoryRouter);

// Register API routes
app.use("/api/v1", apiRouter);

module.exports = app;
