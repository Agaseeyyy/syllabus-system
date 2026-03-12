const { config } = require("dotenv");
const app = require("./app");

config()

const port = process.env.PORT || 8080;
const host = process.env.HOST || "localhost";

app.listen(port, host, () => {
  console.log(`Backend running on http://${host}:${port}`);
});
