const { PrismaClient } = require("./generated/prisma");
const { PrismaBetterSQLite3 } = require("@prisma/adapter-better-sqlite3");

const adapter = new PrismaBetterSQLite3({
  url: env("DATABASE_URL"),
});

const prisma = new PrismaClient({ adapter });

module.exports = { prisma };
