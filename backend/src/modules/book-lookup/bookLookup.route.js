"use strict";

const { Router } = require("express");
const { isAuthenticated } = require("../../middlewares/auth.middleware");
const { searchBooks, getBookById, healthz } = require("./bookLookup.controller");

const router = Router();

// All authenticated roles may call book-lookup endpoints
router.get("/healthz", healthz);
router.get("/:id", isAuthenticated, getBookById);
router.post("/search", isAuthenticated, searchBooks);

module.exports = router;