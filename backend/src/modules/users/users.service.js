const { prisma } = require("../../config/db");

async function listUsers(role) {
  return prisma.user.findMany({
    where: role ? { role } : undefined,
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: "asc" },
  });
}

module.exports = { listUsers };
