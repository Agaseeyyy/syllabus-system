"use strict";

const { prisma } = require("../../shared/lib/db");
const { SiasClient } = require("./client");
const { CONFIG_ID } = require("./sias.constants");
const { unwrapRows, readFacultyRow, text } = require("./normalize");

const FACULTY_KEYS = ["data", "faculties", "faculty", "rows", "items", "results"];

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
 * Refresh the roster cache from one /faculties/ call. There is no User link:
 * instructors are matched to signed-in accounts at sync time by SIAS code and
 * then by unique normalized name. No User rows are read or created.
 */
async function syncFacultyCache({ client, prismaClient = prisma } = {}) {
  const sias = client || SiasClient.fromEnv();
  const payload = await sias.getFaculties();
  const rows = unwrapRows(payload, FACULTY_KEYS);

  const byId = new Map();
  for (const row of rows) {
    const faculty = readSiasFaculty(row);
    // A duplicate facultyId is a SIAS data problem: keep the first row instead
    // of guessing which one is current.
    if (faculty && !byId.has(faculty.siasFacultyId)) {
      byId.set(faculty.siasFacultyId, faculty);
    }
  }

  const lastSyncedAt = new Date();
  let cached = 0;
  for (const faculty of byId.values()) {
    await prismaClient.siasFaculty.upsert({
      where: { siasFacultyId: faculty.siasFacultyId },
      create: { ...faculty, lastSyncedAt },
      update: {
        code: faculty.code,
        name: faculty.name,
        departmentCode: faculty.departmentCode,
        departmentName: faculty.departmentName,
        lastSyncedAt,
      },
    });
    cached += 1;
  }

  await prismaClient.siasSyncConfig.upsert({
    where: { id: CONFIG_ID },
    update: { lastFacultySyncAt: lastSyncedAt },
    create: { id: CONFIG_ID, lastFacultySyncAt: lastSyncedAt },
  });

  return { fetched: rows.length, cached, lastSyncedAt };
}

module.exports = { syncFacultyCache, readSiasFaculty };
