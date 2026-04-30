const { getAuth } = require("../middlewares/auth.middleware");
const { findCoursesAsLookup } = require("../service/courses.service");

async function getCoursesByInstructor(req, res) {
  const auth = await getAuth();
  const session = await auth.api.getSession({
    headers: req.headers,
  });

  if (!session || !session.user) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const instructorId = session.user.id;

  const courses = await findCoursesAsLookup({ instructorId });
  res.json(courses);
}

module.exports = {
  getCoursesByInstructor,
};
