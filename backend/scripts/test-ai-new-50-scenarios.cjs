"use strict";

const path = require("node:path");
const { cases } = require("./test-ai-expanded-cases.cjs");
const { cases: nextCases } = require("./test-ai-new-50-cases.cjs");

cases.push(...nextCases);
process.env.QA_CASE_IDS ||= nextCases.map(testCase => testCase.id).join(",");
process.env.QA_CONCURRENCY ||= "4";
process.env.QA_IMPORTED_SOURCE_ID ||= "cmv6xabih00005usew2ktybwd";
process.env.QA_OUTPUT ||= path.resolve(
  __dirname,
  "../../test-results/ai-expanded-50-" + new Date().toISOString().replaceAll(":", "-"),
);

require("./test-ai-expanded-scenarios.cjs");
