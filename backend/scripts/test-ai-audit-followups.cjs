"use strict";

const path = require("node:path");
const { cases } = require("./test-ai-expanded-cases.cjs");
const { cases: auditCases } = require("./test-ai-audit-followup-cases.cjs");
const { cases: newCases } = require("./test-ai-new-50-cases.cjs");

cases.push(...newCases, ...auditCases);
process.env.QA_CASE_IDS ||= ["E070", "E078", "E095", "E098", "E100", "E102", "E104", "E105", "E107", "E109", "E110", "E112", "E113"].join(",");
process.env.QA_CONCURRENCY ||= "4";
process.env.QA_IMPORTED_SOURCE_ID ||= "cmv6xabih00005usew2ktybwd";
process.env.QA_OUTPUT ||= path.resolve(
  __dirname,
  "../../test-results/ai-audit-followup-" + new Date().toISOString().replaceAll(":", "-"),
);

require("./test-ai-expanded-scenarios.cjs");
