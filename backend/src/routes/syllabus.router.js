const { Router } = require("express");
const syllabusController = require("../controllers/syllabus.controller");

const router = Router();

router.get("/", syllabusController.listSyllabus);

module.exports = router;
