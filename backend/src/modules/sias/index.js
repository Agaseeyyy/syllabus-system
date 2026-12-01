"use strict";

// Public interface of the SIAS integration: RPA sync, status, scope discovery,
// first sign-in sync, faculty cache, and the scheduled job.

const { SiasClient, SiasApiError, readConfig, assertConfigured } = require("./client");
const { runRpaSync } = require("./rpa-sync.service");
const { getRpaSyncStatus } = require("./sias-status.service");
const { runInstructorSync } = require("./instructor-sync.service");
const { discoverInstructorScope } = require("./scope.service");
const { syncFacultyCache } = require("./faculty-cache.service");
const { startRpaSyncJob } = require("./rpa-sync.job");
const {
  parsePeriod,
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
