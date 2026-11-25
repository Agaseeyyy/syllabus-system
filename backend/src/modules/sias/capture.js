"use strict";

const { isLegacySubjectLoad, text } = require("./normalize");

/**
 * Adapt a captured subject-load payload to the client surface runSiasSync
 * expects. The legacy payload lists its own department faculty in instDict, so
 * an uploaded capture needs no credentials or /faculties/ call.
 */
function captureFaculties(payload) {
  if (!isLegacySubjectLoad(payload)) return [];
  return Object.values(payload.instDict)
    .map((row) => ({
      facultyCode: text(row?.Code),
      facultyName: text(row?.Name),
    }))
    .filter((row) => row.facultyCode);
}

function captureClient(payload) {
  return {
    getFaculties: async () => captureFaculties(payload),
    getSubjectLoad: async () => payload,
  };
}

module.exports = { captureClient, captureFaculties };
