var express = require("express");
var router = express.Router();

/* GET home page. */
router.get("/", function (req, res, next) {
  const frontendUrl = process.env.FRONTEND_URL;

  if (!frontendUrl) {
    return res
      .status(500)
      .send("Frontend URL not configured. Please Contact the administrator.");
  }

  return res.redirect(frontendUrl);
});

module.exports = router;
