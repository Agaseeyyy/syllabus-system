const { config } = require("dotenv");
config();
const app = require("./app");

// Crash safety: log & survive unhandled rejections/exceptions gracefully
process.on("unhandledRejection", (reason) => {
  console.error("[CRASH] unhandledRejection:", reason instanceof Error ? reason.message : reason);
  if (reason instanceof Error && reason.stack) console.error(reason.stack);
});
process.on("uncaughtException", (err) => {
  console.error("[CRASH] uncaughtException:", err.message);
  if (err.stack) console.error(err.stack);
});

const port = process.env.PORT || 8080;
const host = process.env.HOST || "dual";

const start = (h) =>
  app.listen(port, h, () => console.log(`Backend running on ${h}:${port}`));

(async () => {
  try { await require("./src/modules/admin/ai-config.service").syncEnvFromDb(); } catch (e) { console.warn("[ai-config] syncEnvFromDb failed", e?.message); }
  if (host === "dual") {
    start("0.0.0.0");
    start("::1");
  } else {
    start(host);
  }
})();

