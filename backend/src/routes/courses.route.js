const { Router } = require("express");
const { getCoursesByInstructor } = require("../controllers/courses.controller");

const router = Router();

router.get("/instructor", getCoursesByInstructor);

module.exports = router;
