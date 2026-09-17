const { defineConfig, env } = require("prisma/config");
require("dotenv/config");

const datasource = { url: env("DATABASE_URL") };
if (process.env.SHADOW_DATABASE_URL) {
  datasource.shadowDatabaseUrl = process.env.SHADOW_DATABASE_URL;
}

module.exports = defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    // seed.js calls cleanDatabase() unconditionally in main(), which deletes
    // 11 tables. It refuses to run unless ALLOW_DATABASE_WIPE is set, so this
    // entry is safe: `prisma db seed` now exits 1 instead of wiping data.
    seed: "tsx prisma/seed.js",
  },
  datasource,
});
