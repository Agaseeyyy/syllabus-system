const express = require("express");
const router = express.Router();
const apiRouter = express.Router();
const { API_PREFIX } = require("../constants/routes");

const syllabusRouter = require("../modules/syllabus/syllabus.router");
const templateRouter = require("../modules/templates/template.routes");
const repositoryRouter = require("../modules/repository/repository.router");
const dashboardRouter = require("../modules/dashboard/dashboard.route");
const coursesRouter = require("../modules/courses/courses.route");
const curriculumRouter = require("../modules/courses/curriculum.route");
const aiRouter = require("../modules/ai/ai.route");
const testController = require("../modules/test/test.controller");

/* GET home page. */
router.get("/", function (req, res, next) {
  const frontendUrl = process.env.FRONTEND_URL;

  if (!frontendUrl) {
    return res
      .status(500)
      .send("Frontend URL not configured. Please Contact the administrator.");
  }

  return res.redirect(frontendUrl);
});

apiRouter.use("/syllabus", syllabusRouter);
apiRouter.use("/templates", templateRouter);
apiRouter.use("/repository", repositoryRouter);
apiRouter.use("/dashboard", dashboardRouter);
apiRouter.use("/test", testController);
apiRouter.use("/courses", coursesRouter);
apiRouter.use("/curriculums", curriculumRouter);
const usersRouter = require("../modules/users/users.route");
const bookLookupRouter = require("../modules/book-lookup/routes/bookLookup.route");

apiRouter.use("/ai", aiRouter);
apiRouter.use("/book-lookup", bookLookupRouter);
apiRouter.use("/users", usersRouter);

router.use(API_PREFIX, apiRouter);

module.exports = router;
