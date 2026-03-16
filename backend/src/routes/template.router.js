const { Router } = require("express");
const templateController = require("../controllers/template.controller");

const router = Router();

router.get("/", templateController.list);

module.exports = router;
