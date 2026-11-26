"use strict";

const { prisma } = require("../../shared/lib/db");
const { SiasClient } = require("./client");
const {
  unwrapRows,
  readFacultyRow,
  normalizeCode,
  text,
} = require("./normalize");

const FACULTY_KEYS = ["data", "faculties", "faculty", "rows", "items", "results"];
const CONFIG_ID = "default";

/**
 * One SIAS faculty row -> one cache row. `facultyId` is the stable identity;
 * `facultyCode` may repeat and is therefore only indexed.
 */
function readSiasFaculty(row) {
  const parsed = readFacultyRow(row);
  if (!parsed) return null;
  const siasFacultyId = text(row.facultyId ?? row.id ?? row.facultyCode ?? row.code);
  if (!siasFacultyId) return null;
  return {
    siasFacultyId,
    code: parsed.code,
    name: parsed.name ?? parsed.code,
    departmentCode: parsed.departmentCode ?? null,
    departmentName: parsed.departmentName ?? null,
  };
}

/**
 * Refresh the faculty cache from one /faculties/ call and link app users only
 * where exactly one faculty row and exactly one User.siasInstructorCode agree.
 * No User rows are created: the cache also holds faculty without accounts.
 */
async function syncFacultyCache({ client, prismaClient = prisma } = {}) {
  const sias = client || SiasClient.fromEnv();
  const payload = await sias.getFaculties();

  const byId = new Map();
  for (const row of unwrapRows(payload, FACULTY_KEYS)) {
    const faculty = readSiasFaculty(row);
    // A duplicate facultyId is a SIAS data problem: keep the first row instead
    // of guessing which one is current.
    if (faculty && !byId.has(faculty.siasFacultyId)) {
      byId.set(faculty.siasFacultyId, faculty);
    }
  }
  const faculties = [...byId.values()];

  const users = await prismaClient.user.findMany({
    where: { siasInstructorCode: { not: null } },
    select: { id: true, siasInstructorCode: true },
  });
  const usersByCode = new Map();
  for (const user of users) {
    const key = normalizeCode(user.siasInstructorCode);
    if (!key) continue;
    const bucket = usersByCode.get(key) ?? [];
    bucket.push(user);
    usersByCode.set(key, bucket);
  }
  const facultyByCode = new Map();
  for (const faculty of faculties) {
    const key = normalizeCode(faculty.code);
    if (!key) continue;
    const bucket = facultyByCode.get(key) ?? [];
    bucket.push(faculty);
    facultyByCode.set(key, bucket);
  }

  const linkByFacultyId = new Map();
  const claimedUserIds = new Set();
  for (const [key, candidates] of facultyByCode) {
    const matchedUsers = usersByCode.get(key) ?? [];
    if (candidates.length !== 1 || matchedUsers.length !== 1) continue;
    const user = matchedUsers[0];
    // userId is unique on the cache: one account cannot back two faculty rows.
    if (claimedUserIds.has(user.id)) continue;
    claimedUserIds.add(user.id);
    linkByFacultyId.set(candidates[0].siasFacultyId, user.id);
  }

  const lastSyncedAt = new Date();
  let upserted = 0;
  for (const faculty of faculties) {
    const userId = linkByFacultyId.get(faculty.siasFacultyId) ?? null;
    await prismaClient.siasFaculty.upsert({
      where: { siasFacultyId: faculty.siasFacultyId },
      create: { ...faculty, lastSyncedAt, userId },
      update: {
        code: faculty.code,
        name: faculty.name,
        departmentCode: faculty.departmentCode,
        departmentName: faculty.departmentName,
        lastSyncedAt,
        // Always rewrite the link, including null: a user whose SIAS code
        // changed must not keep pointing at an old faculty row.
        userId,
      },
    });
    upserted += 1;
  }

  await prismaClient.siasSyncConfig.upsert({
    where: { id: CONFIG_ID },
    update: { lastFacultySyncAt: lastSyncedAt },
    create: { id: CONFIG_ID, lastFacultySyncAt: lastSyncedAt },
  });

  return {
    fetched: unwrapRows(payload, FACULTY_KEYS).length,
    cached: upserted,
    linkedUsers: claimedUserIds.size,
    lastSyncedAt,
  };
}

module.exports = { syncFacultyCache, readSiasFaculty };
