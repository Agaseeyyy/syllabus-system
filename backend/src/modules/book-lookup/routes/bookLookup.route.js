const { Router } = require("express");
const { isAuthenticated } = require("../../../middlewares/auth.middleware");
const { searchBooks, getBookById, healthz } = require("../controllers/bookLookup.controller");

const router = Router();


router.get("/healthz", healthz);
router.get("/:id", isAuthenticated, getBookById);
router.post("/search", isAuthenticated, searchBooks);

module.exports = router;
