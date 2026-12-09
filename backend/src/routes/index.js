const { Router } = require("express");
const { API_PREFIX } = require("../shared/constants/routes");

const syllabusRoutes = require("../modules/syllabus/syllabus.routes");
const templateRoutes = require("../modules/templates/template.routes");
const repositoryRoutes = require("../modules/repository/repository.routes");
const dashboardRoutes = require("../modules/dashboard/dashboard.routes");
const coursesRoutes = require("../modules/courses/courses.routes");
const programPlanRoutes = require("../modules/courses/program-plan.routes");
const courseLoadHistoryRoutes = require("../modules/courses/course-load-history.routes");
const aiRoutes = require("../modules/ai/ai.routes");
const usersRoutes = require("../modules/users/users.routes");
const bookLookupRoutes = require("../modules/book-lookup/book-lookup.routes");
const settingsRoutes = require("../modules/settings/settings.routes");
const annotationSettingsRoutes = require("../modules/annotations/routes");
const adminRoutes = require("../modules/admin/admin.routes");
const siasRoutes = require("../modules/sias/routes");
const notificationsRoutes = require("../modules/notifications/notifications.routes");

const router = Router();
const apiRouter = Router();

router.get("/", (req, res) => {
  const frontendUrl = process.env.FRONTEND_URL;

  if (!frontendUrl) {
    return res
      .status(500)
      .send("Frontend URL not configured. Please Contact the administrator.");
  }

  return res.redirect(frontendUrl);
});

apiRouter.use("/syllabus", syllabusRoutes);
apiRouter.use("/templates", templateRoutes);
apiRouter.use("/repository", repositoryRoutes);
apiRouter.use("/dashboard", dashboardRoutes);
apiRouter.use("/courses", coursesRoutes);
apiRouter.use("/program-plans", programPlanRoutes);
apiRouter.use("/course-load-history", courseLoadHistoryRoutes);
apiRouter.use("/ai", aiRoutes);
apiRouter.use("/book-lookup", bookLookupRoutes);
apiRouter.use("/users", usersRoutes);
apiRouter.use("/settings/annotations", annotationSettingsRoutes);
apiRouter.use("/settings", settingsRoutes);
apiRouter.use("/admin", adminRoutes);
apiRouter.use("/sias", siasRoutes);
apiRouter.use("/notifications", notificationsRoutes);

router.use(API_PREFIX, apiRouter);

module.exports = router;
