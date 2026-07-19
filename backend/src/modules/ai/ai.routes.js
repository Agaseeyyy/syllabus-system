const { Router } = require("express");
const aiController = require("./ai.controller");
const router = Router();

router.post("/generate-syllabus", aiController.generateSyllabusSuggestion);
router.get("/generate-syllabus/:jobId", aiController.getSyllabusSuggestionJob);

module.exports = router;
