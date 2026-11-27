"use strict";

// Public interface of the SIAS integration. The sync CLI and tests import from
// here; callers that only need the authorization fallback may import the
// resolver directly to keep the module graph small.

const { SiasClient, SiasApiError, readConfig, assertConfigured } = require("./client");
const { runSiasSync } = require("./sync.service");
const { runRpaSync, getRpaSyncStatus } = require("./rpa-sync.service");
const { runInstructorSync } = require("./instructor-sync.service");
const { discoverInstructorScope } = require("./scope.service");
const { syncFacultyCache } = require("./faculty-cache.service");
const { startRpaSyncJob } = require("./rpa-sync.job");
const { captureClient, captureFaculties } = require("./capture");
const {
  resolveTermAssignment,
  findTermAssignmentsForInstructor,
  hasTermAssignments,
} = require("./assignment-resolver");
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
  runSiasSync,
  runRpaSync,
  runInstructorSync,
  discoverInstructorScope,
  getRpaSyncStatus,
  syncFacultyCache,
  startRpaSyncJob,
  captureClient,
  captureFaculties,
  resolveTermAssignment,
  findTermAssignmentsForInstructor,
  hasTermAssignments,
  parsePeriod,
  unwrapRows,
  readFacultyRow,
  readSubjectLoadRow,
  normalizeCode,
  normalizeName,
};
