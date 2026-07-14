const { Router } = require("express");
const { searchBooks, getBookById, healthz } = require("./bookLookup.controller");

const router = Router();


router.get("/healthz", healthz);
router.get("/:id", getBookById);
router.post("/search", searchBooks);

module.exports = router;
