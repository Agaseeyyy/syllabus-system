"use strict";

const { prisma } = require("../../shared/lib/db");
const { nameKey, firstLastKey, normalizeCode } = require("./normalize");
const { runRpaSync } = require("./rpa-sync.service");

/**
 * Resolve a signed-in user to one SIAS faculty row. The stored code wins; a
 * unique normalized full name is next; first+last is the Google fallback.
 * Ambiguous matches are returned, never guessed.
 */
async function findSiasFacultyForUser({ user, prismaClient = prisma }) {
  const storedCode = normalizeCode(user.siasInstructorCode);
  if (storedCode) {
    const byCode = await prismaClient.siasFaculty.findFirst({
      where: { code: user.siasInstructorCode },
      select: { code: true, name: true },
    });
    return {
      code: byCode?.code ?? user.siasInstructorCode,
      name: byCode?.name ?? null,
      matchedBy: "siasInstructorCode",
    };
  }

  const faculties = await prismaClient.siasFaculty.findMany({
    select: { code: true, name: true },
  });
  const full = nameKey(user.name);
  const fullMatches = faculties.filter((faculty) => nameKey(faculty.name) === full);
  if (fullMatches.length === 1) {
    return { ...fullMatches[0], matchedBy: "name" };
  }
  if (fullMatches.length > 1) {
    return {
      reason: "ambiguous_name",
      candidates: fullMatches.map((faculty) => faculty.code),
    };
  }

  const loose = firstLastKey(user.name);
  const looseMatches = faculties.filter(
    (faculty) => firstLastKey(faculty.name) === loose,
  );
  if (looseMatches.length === 1) {
    return { ...looseMatches[0], matchedBy: "firstNameLastName" };
  }
  if (looseMatches.length > 1) {
    return {
      reason: "ambiguous_name",
      candidates: looseMatches.map((faculty) => faculty.code),
    };
  }

  return { reason: "not_mapped" };
}

/**
 * Fetch and apply only this instructor's current load. The weekly/manual full
 * sync places courses; this scoped run writes only this instructor's roster
 * links and leaves placements, class components, and sync status alone.
 */
async function runInstructorSync({
  userId,
  client,
  prismaClient = prisma,
} = {}) {
  const user = await prismaClient.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, siasInstructorCode: true },
  });
  if (!user) return { matched: false, reason: "user_not_found" };

  const faculty = await findSiasFacultyForUser({ user, prismaClient });
  if (!faculty.code) return { matched: false, ...faculty };

  const report = await runRpaSync({
    instructorCode: faculty.code,
    instructorUserId: user.id,
    client,
    prismaClient,
    writeStatus: false,
    refreshFaculty: false,
  });

  return {
    matched: true,
    code: faculty.code,
    name: faculty.name,
    matchedBy: faculty.matchedBy,
    rosterLinks: report.stats.rosterLinks,
    rosterLinksAdded: report.stats.rosterLinksAdded,
    report,
  };
}

module.exports = {
  findSiasFacultyForUser,
  runInstructorSync,
};
