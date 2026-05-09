const { Router } = require("express");
const aiController = require("../controllers/ai.controller");
const router = Router();

router.post("/generate-syllabus", aiController.generateSyllabusSuggestion);

module.exports = router;
