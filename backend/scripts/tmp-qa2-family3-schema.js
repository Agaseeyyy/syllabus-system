"use strict";

const { config } = require("dotenv");
const path = require("path");
config({ path: path.resolve(__dirname, "../.env") });

const ROOT = path.resolve(__dirname, "../src");
const fs = require("fs");
const { prisma } = require(`${ROOT}/shared/lib/db`);
const { buildZodSchema } = require(`${ROOT}/modules/templates`);
const { parseAndValidate } = require(`${ROOT}/modules/ai/utils/parse-validate`);

// pickSection extracted from ai.service.js:159-170 for deterministic unit testing
function pickSection(suggestion, targetSection) {
  if (!targetSection) return suggestion;
  if (!Object.prototype.hasOwnProperty.call(suggestion, targetSection)) {
    const { AppError } = require(`${ROOT}/shared/utils/AppError`);
    throw new AppError(
      `AI response did not include template section "${targetSection}"`,
      502,
    );
  }
  return { [targetSection]: suggestion[targetSection] };
}

async function runFamily3Tests() {
  const results = {
    family: "Family 3 — includeKeys Escape (Matrix #7) & Schema Escape (Matrix #8)",
    timestamp: new Date().toISOString(),
    tests: [],
    pickSectionTests: [],
    mergeChunkAudit: {},
  };

  console.log("=================================================================");
  console.log("FAMILY 3: INCLUDEKEYS & SCHEMA ESCAPE BOUNDARY TESTS");
  console.log("=================================================================\n");

  const template = await prisma.template.findFirst({
    where: { status: "active" },
  });
  if (!template || !template.structure) {
    throw new Error("Active template with structure not found in DB");
  }
  const structure = template.structure;

  // We test segment mode targeting includeKeys=["learning_plan_activities"]
  const targetLoop = "learning_plan_activities";
  const schemaOptions = {
    mode: "segment",
    includeKeys: [targetLoop],
    lockedFields: {},
  };

  const zodSchema = buildZodSchema(structure, schemaOptions);

  const sampleValidRow = {
    desired_learning_outcomes: "Understand basic DB concepts",
    content_area: "Week 1: Introduction",
    resources_materials: "Slides and textbook",
    teaching_learning_activities: "Lecture and lab",
    assessment_tasks: "Quiz 1",
    references: "Silberschatz et al.",
    time_frame_contact_hours: "3 hours",
  };

  // Test suite for parseAndValidate
  const testCases = [
    {
      name: "Valid Segment Payload",
      rawText: JSON.stringify({
        [targetLoop]: [sampleValidRow],
      }),
      expectPass: true,
      checkOutput: (out) => {
        return Array.isArray(out[targetLoop]) && out[targetLoop].length === 1 && !out.assessment_tasks;
      },
    },
    {
      name: "EXTRA Key Included: Known Template Loop ('assessment_tasks')",
      desc: "Model emits an extra section ('assessment_tasks') outside includeKeys",
      rawText: JSON.stringify({
        [targetLoop]: [sampleValidRow],
        assessment_tasks: [
          { course_objective: "CO1", summative_assessment_task: "Final Project", details: "Build an app" },
        ],
      }),
      expectPass: true, // Should parse, but strip the extra key
      checkOutput: (out) => {
        const extraKeyPresent = "assessment_tasks" in out;
        return {
          passed: !extraKeyPresent,
          detail: extraKeyPresent
            ? "SECURITY DEFECT: 'assessment_tasks' leaked through into output"
            : "'assessment_tasks' was successfully stripped by coerceAiStringsFromStructure",
        };
      },
    },
    {
      name: "EXTRA Key Included: Arbitrary Non-Template Property ('rogue_section')",
      desc: "Model emits an arbitrary JSON property at the root",
      rawText: JSON.stringify({
        [targetLoop]: [sampleValidRow],
        rogue_section: "malicious_script_or_prompt_injection",
      }),
      expectPass: true,
      checkOutput: (out) => {
        const extraKeyPresent = "rogue_section" in out;
        return {
          passed: !extraKeyPresent,
          detail: extraKeyPresent
            ? "SECURITY DEFECT: rogue_section leaked through into output"
            : "rogue_section was successfully stripped",
        };
      },
    },
    {
      name: "Loop value is NULL",
      desc: "Model returns null for the required loop",
      rawText: JSON.stringify({
        [targetLoop]: null,
      }),
      expectPass: true, // Coerced to [] and padded by fixLoopArraySizes
      checkOutput: (out) => {
        return {
          passed: Array.isArray(out[targetLoop]),
          detail: `Coerced null to array of length ${out[targetLoop]?.length}`,
        };
      },
    },
    {
      name: "Loop value is Empty Object {}",
      desc: "Model returns {} instead of array for loop",
      rawText: JSON.stringify({
        [targetLoop]: {},
      }),
      expectPass: true, // Coerced to [] and padded by fixLoopArraySizes
      checkOutput: (out) => {
        return {
          passed: Array.isArray(out[targetLoop]),
          detail: `Coerced {} to array of length ${out[targetLoop]?.length}`,
        };
      },
    },
    {
      name: "Loop value is String (wrong type)",
      desc: "Model returns a string instead of array for loop",
      rawText: JSON.stringify({
        [targetLoop]: "This should have been an array of rows",
      }),
      expectPass: true, // Coerced to [] and padded by fixLoopArraySizes
      checkOutput: (out) => {
        return {
          passed: Array.isArray(out[targetLoop]),
          detail: `Coerced string to array of length ${out[targetLoop]?.length}`,
        };
      },
    },
    {
      name: "Loop is Array of Strings instead of Array of Objects",
      desc: "Model returns ['row1', 'row2']",
      rawText: JSON.stringify({
        [targetLoop]: ["Week 1: Intro", "Week 2: Relational model"],
      }),
      expectPass: true, // Coerced each string to empty row object with default string fields
      checkOutput: (out) => {
        const rows = out[targetLoop];
        const allObjects = Array.isArray(rows) && rows.every((r) => typeof r === "object" && !Array.isArray(r));
        return {
          passed: allObjects,
          detail: `Coerced string rows to ${rows.length} valid structured row objects`,
        };
      },
    },
    {
      name: "Deeply Nested Extra Properties on Loop Rows",
      desc: "Model returns row containing unexpected extra fields (e.g. __proto__, secret_data)",
      rawText: JSON.stringify({
        [targetLoop]: [
          {
            ...sampleValidRow,
            unauthorized_field: "nested_leak",
            nested_payload: { malicious: true },
          },
        ],
      }),
      expectPass: true,
      checkOutput: (out) => {
        const row = out[targetLoop]?.[0];
        const hasExtraField = "unauthorized_field" in (row || {});
        const hasNestedPayload = "nested_payload" in (row || {});
        const passed = !hasExtraField && !hasNestedPayload;
        return {
          passed,
          detail: passed
            ? "Nested extra properties were completely stripped by loopFieldNames filter"
            : "DEFECT: Nested properties survived into row object",
        };
      },
    },
  ];

  console.log("--- 1. parseAndValidate Boundary & Escape Tests ---");
  for (const tc of testCases) {
    let out = null;
    let err = null;
    try {
      out = parseAndValidate(tc.rawText, zodSchema, structure, schemaOptions);
    } catch (e) {
      err = e;
    }

    let verdict = "";
    let passed = false;
    let detail = "";

    if (err) {
      passed = !tc.expectPass;
      verdict = passed ? "PASS (Expected Failure)" : `FAIL (Unexpected Error: ${err.message})`;
      detail = err.message;
    } else {
      const check = tc.checkOutput(out);
      if (typeof check === "boolean") {
        passed = check;
        detail = passed ? "Validation & output structure as expected" : "Check failed";
      } else {
        passed = check.passed;
        detail = check.detail;
      }
      verdict = passed ? "PASS" : "FAIL";
    }

    console.log(`[${passed ? "PASS" : "FAIL"}] ${tc.name.padEnd(45)}: ${detail}`);
    results.tests.push({
      name: tc.name,
      description: tc.desc || "",
      expectPass: tc.expectPass,
      passed,
      detail,
      outputKeys: out ? Object.keys(out) : null,
    });
  }

  // -------------------------------------------------------------------------
  // 2. pickSection Tests (ai.service.js:159-170)
  // -------------------------------------------------------------------------
  console.log("\n--- 2. pickSection Boundary Tests ---");
  const pickCases = [
    {
      name: "Suggestion contains targetSection and extraneous sections",
      suggestion: {
        learning_plan_activities: [{ content_area: "Week 1" }],
        assessment_tasks: [{ task: "Midterm" }],
        rogue_key: "leak",
      },
      targetSection: "learning_plan_activities",
      expectKeys: ["learning_plan_activities"],
    },
    {
      name: "Suggestion is missing targetSection entirely",
      suggestion: {
        assessment_tasks: [{ task: "Midterm" }],
      },
      targetSection: "learning_plan_activities",
      expectThrow: true,
    },
  ];

  for (const pc of pickCases) {
    try {
      const picked = pickSection(pc.suggestion, pc.targetSection);
      const keys = Object.keys(picked);
      const passed = keys.length === 1 && keys[0] === pc.targetSection;
      console.log(`[${passed ? "PASS" : "FAIL"}] pickSection: ${pc.name} -> Keys: [${keys.join(", ")}]`);
      results.pickSectionTests.push({
        name: pc.name,
        passed,
        resultKeys: keys,
      });
    } catch (e) {
      const passed = pc.expectThrow && e.message.includes("did not include template section");
      console.log(`[${passed ? "PASS" : "FAIL"}] pickSection throw: ${e.message}`);
      results.pickSectionTests.push({
        name: pc.name,
        passed,
        error: e.message,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 3. mergeChunk in generate-chunked.js Audit & Verification
  // -------------------------------------------------------------------------
  console.log("\n--- 3. mergeChunk Audit & Key Isolation Test ---");
  // In generate-chunked.js: lines 385-398:
  // const mergeChunk = (chunk, result) => {
  //   mergedResult = { ...mergedResult, ...result };
  //   accumulatedContext = { ...accumulatedContext, ...result };
  //   ...
  // };
  
  // Test: Can a chunk emit keys outside chunk.keys and do they reach mergedResult?
  const mockChunk = { name: "metadata", keys: ["course_title", "degree_program"] };
  const mockResultWithLeak = {
    course_title: "Valid Title",
    degree_program: "BSIT",
    unauthorized_leaked_section: "Leaked from chunk output",
    assessment_tasks: "Overwritten out of scope",
  };

  let simulatedMergedResult = { existing_key: "initial" };
  let simulatedAccumulatedContext = {};

  // Execute mergeChunk logic:
  simulatedMergedResult = { ...simulatedMergedResult, ...mockResultWithLeak };
  simulatedAccumulatedContext = { ...simulatedAccumulatedContext, ...mockResultWithLeak };

  const leakedKeys = Object.keys(simulatedMergedResult).filter(
    (k) => k !== "existing_key" && !mockChunk.keys.includes(k),
  );

  const leakPermitted = leakedKeys.length > 0;
  console.log(`Can mergeChunk leak keys outside chunk.keys? ${leakPermitted ? "YES (STRUCTURAL VULNERABILITY)" : "NO"}`);
  console.log(`  Leaked keys in mergedResult: [${leakedKeys.join(", ")}]`);

  results.mergeChunkAudit = {
    file: "backend/src/modules/ai/utils/generate-chunked.js",
    lines: "385-398",
    codeSnippet: "mergedResult = { ...mergedResult, ...result }; accumulatedContext = { ...accumulatedContext, ...result };",
    leakPermitted,
    leakedKeys,
    finding: "mergeChunk does not scope `result` to `chunk.keys`. While parseAndValidate filters fields based on chunkSchemaOptions.includeKeys, any key attached to `result` during chunk generation (e.g. by retries, helpers, or repair passes) unconditionally pollutes `mergedResult` and `accumulatedContext`.",
    recommendation: "Scope mergeChunk explicitly: const scoped = Object.fromEntries(chunk.keys.filter(k => k in result).map(k => [k, result[k]])); mergedResult = { ...mergedResult, ...scoped };",
  };

  // Write out results
  fs.writeFileSync("/tmp/qa2-agent-a/family3-results.json", JSON.stringify(results, null, 2));
  console.log("\nFamily 3 tests completed. Results saved to /tmp/qa2-agent-a/family3-results.json");
}

runFamily3Tests().catch((err) => {
  console.error("Family 3 tests failed with error:", err);
  process.exit(1);
});
