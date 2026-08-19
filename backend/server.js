const { config } = require("dotenv");
config();
const app = require("./app");

const port = process.env.PORT || 8080;
const host = process.env.HOST || "dual";

const start = (h) =>
  app.listen(port, h, () => console.log(`Backend running on ${h}:${port}`));

if (host === "dual") {
  start("0.0.0.0");
  start("::1");
} else {
  start(host);
}

