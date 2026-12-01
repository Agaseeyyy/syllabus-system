"use strict";

// Public interface of the SIAS integration: RPA sync, status, scope discovery,
// first sign-in sync, faculty cache, and the scheduled job.

const { SiasClient, SiasApiError, readConfig, assertConfigured } = require("./client");
const { runRpaSync } = require("./sync/sync.service");
const { getRpaSyncStatus } = require("./sync/status");
const { runInstructorSync } = require("./faculty/instructor-sync.service");
const { discoverInstructorScope } = require("./scope/discover.service");
const { syncFacultyCache } = require("./faculty/cache");
const { startRpaSyncJob } = require("./sync/job");
const { parsePeriod } = require("./period");
const {
  unwrapRows,
  readFacultyRow,
  readSubjectLoadRow,
  normalizeCode,
  normalizeName,
} = require("./normalize");

module.exports = {
  SiasClient,
  SiasApiError,
  readConfig,
  assertConfigured,
  runRpaSync,
  runInstructorSync,
  discoverInstructorScope,
  getRpaSyncStatus,
  syncFacultyCache,
  startRpaSyncJob,
  parsePeriod,
  unwrapRows,
  readFacultyRow,
  readSubjectLoadRow,
  normalizeCode,
  normalizeName,
};
