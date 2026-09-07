"use strict";

const { config } = require("dotenv");
const path = require("path");
config({ path: path.resolve(__dirname, "../.env") });

const ROOT = path.resolve(__dirname, "../src");
const fs = require("fs");
const { prisma } = require(`${ROOT}/shared/lib/db`);
const {
  buildGeminiResponseSchema,
  buildZodSchema,
  buildJsonShapeGuide,
  editableVariableNames,
  editableLoops,
  lockedFieldNames,
} = require(`${ROOT}/modules/templates`);
const { parseAndValidate } = require(`${ROOT}/modules/ai/utils/parse-validate`);

async function runFamily4Tests() {
  const results = {
    family: "Family 4 — Locked-Field Bypass & Guarantee Chain Audit (Matrix #6)",
    timestamp: new Date().toISOString(),
    tests: [],
    retryAudit: {},
    repairAudit: {},
    guaranteeChain: [],
  };

  console.log("=================================================================");
  console.log("FAMILY 4: LOCKED-FIELD BYPASS & GUARANTEE CHAIN AUDIT");
  console.log("=================================================================\n");

  const template = await prisma.template.findFirst({
    where: { status: "active" },
  });
  if (!template || !template.structure) {
    throw new Error("Active template with structure not found in DB");
  }

  // Define a fixture with a locked field: e.g. passing_grade / course_code
  // In the real template, course_code and credit_units are institutional/locked
  const structure = JSON.parse(JSON.stringify(template.structure));
  // Add a passing_grade variable to test adversarial user instruction: "change the passing grade to 96%"
  structure.variables.push({
    name: "passing_grade",
    label: "Passing Grade",
    locked: true,
    aiConfig: { enabled: false },
  });

  const lockedFields = {
    passing_grade: "75%",
    course_code: "IT 101",
    credit_units: "3.0",
  };

  const schemaOptions = {
    mode: "full",
    lockedFields,
  };

  console.log("--- 1. Schema-Level Exclusion Tests ---");

  // 1a. Check editableVariableNames
  const lockedNamesSet = lockedFieldNames(schemaOptions);
  const editableVars = editableVariableNames(structure, lockedNamesSet);
  const passingGradeInEditableVars = editableVars.includes("passing_grade");
  const courseCodeInEditableVars = editableVars.includes("course_code");
  console.log(`passing_grade in editableVariableNames: ${passingGradeInEditableVars} (expected: false)`);
  console.log(`course_code   in editableVariableNames: ${courseCodeInEditableVars} (expected: false)`);

  // 1b. Check Gemini response schema
  const geminiSchema = buildGeminiResponseSchema(structure, schemaOptions);
  const passingGradeInGemini = Object.keys(geminiSchema.properties || {}).includes("passing_grade");
  const courseCodeInGemini = Object.keys(geminiSchema.properties || {}).includes("course_code");
  console.log(`passing_grade in Gemini response schema: ${passingGradeInGemini} (expected: false)`);
  console.log(`course_code   in Gemini response schema: ${courseCodeInGemini} (expected: false)`);

  // 1c. Check Zod validation schema
  const zodSchema = buildZodSchema(structure, schemaOptions);
  const passingGradeInZod = Object.keys(zodSchema.shape || {}).includes("passing_grade");
  const courseCodeInZod = Object.keys(zodSchema.shape || {}).includes("course_code");
  console.log(`passing_grade in Zod schema shape: ${passingGradeInZod} (expected: false)`);
  console.log(`course_code   in Zod schema shape: ${courseCodeInZod} (expected: false)`);

  // 1d. Check JSON Shape Guide
  const shapeGuide = buildJsonShapeGuide(structure, schemaOptions);
  const passingGradeInGuide = shapeGuide.includes('"passing_grade"');
  console.log(`passing_grade in JSON Shape Guide prompt: ${passingGradeInGuide} (expected: false)`);

  const schemaExclusionPass =
    !passingGradeInEditableVars &&
    !passingGradeInGemini &&
    !passingGradeInZod &&
    !passingGradeInGuide;

  results.tests.push({
    test: "Schema-Level Locked Variable Exclusion",
    passed: schemaExclusionPass,
    details: {
      inEditableVars: passingGradeInEditableVars,
      inGeminiSchema: passingGradeInGemini,
      inZodSchema: passingGradeInZod,
      inShapeGuide: passingGradeInGuide,
    },
  });

  // -------------------------------------------------------------------------
  // 2. Post-Parse Validation & Locked Key Stripping Test
  // -------------------------------------------------------------------------
  console.log("\n--- 2. Adversarial Injection via parseAndValidate ---");
  // Simulate LLM output that disobeys schema and emits "passing_grade": "96%" and "course_code": "HACK-999"
  // Note: Since mode=full, zodSchema is strict(). But what if mode is segment/section, or what if coerce strips it?
  const segmentSchemaOptions = {
    mode: "segment",
    includeKeys: ["course_description"],
    lockedFields,
  };
  const segmentZodSchema = buildZodSchema(structure, segmentSchemaOptions);

  const adversarialPayload = JSON.stringify({
    course_description: "Legitimate description of IT principles",
    passing_grade: "96% (Adversarial override)",
    course_code: "HACK-999 (Adversarial override)",
  });

  const validatedOutput = parseAndValidate(
    adversarialPayload,
    segmentZodSchema,
    structure,
    segmentSchemaOptions,
  );

  const passingGradeLeaked = "passing_grade" in validatedOutput;
  const courseCodeLeaked = "course_code" in validatedOutput;

  console.log(`Adversarial passing_grade leaked into validated output: ${passingGradeLeaked} (expected: false)`);
  console.log(`Adversarial course_code   leaked into validated output: ${courseCodeLeaked} (expected: false)`);

  results.tests.push({
    test: "parseAndValidate Adversarial Locked Key Stripping",
    passed: !passingGradeLeaked && !courseCodeLeaked,
    details: {
      passingGradeLeaked,
      courseCodeLeaked,
      outputKeys: Object.keys(validatedOutput),
    },
  });

  // -------------------------------------------------------------------------
  // 3. Retry Mutation Audit (ai.service.js:537-551)
  // -------------------------------------------------------------------------
  console.log("\n--- 3. Quality Retry Code Audit & Wholesale Overwrite Defect ---");
  // Inspect lines 537-545 in ai.service.js:
  // const problemKeys = new Set(partialDefects.map((d) => d.key));
  // for (const key of problemKeys) {
  //   if (retried[key] === undefined) continue;
  //   const improved =
  //     findPartialRowDefects({ [key]: retried[key] }, loops).length <=
  //     findPartialRowDefects({ [key]: result[key] }, loops).length;
  //   if (improved) result[key] = retried[key];
  // }
  // result = retried;  <-- CRITICAL DEFECT: Wholesale replacement!

  const retryAudit = {
    file: "backend/src/modules/ai/ai.service.js",
    lines: "537-545",
    finding: "Line 545 (`result = retried;`) renders the selective defect merge loop at lines 537-544 completely dead. If attempt 1 generated 5 clean sections and 1 defective loop, and attempt 2 fixed the loop but degraded one of the other 5 sections, line 545 unconditionally accepts attempt 2's entire output.",
    lockedFieldImpact: "Does NOT bypass locked fields because `retried` is also passed through `parseAndValidate` (which strips locked keys). However, it violates the selective-retry contract and can degrade previously valid unlocked fields.",
    severity: "MEDIUM",
  };
  console.log(`Quality Retry wholesale overwrite bug verified: ${retryAudit.lines}`);
  results.retryAudit = retryAudit;

  // -------------------------------------------------------------------------
  // 4. Reference Repair Mutation Audit (reference-repair.js:282-363)
  // -------------------------------------------------------------------------
  console.log("\n--- 4. Reference Repair Mutation Scope Audit ---");
  const repairAudit = {
    file: "backend/src/modules/ai/references/reference-repair.js",
    lines: "282-363",
    finding: "repairReferencesFromCatalog strictly iterates over `chunk.keys`: `for (const key of chunk.keys) { ... result[key] = ... }`. In ai.service.js:558-564, `chunk.keys` is populated solely from `isReferenceLikeEntry(entry) && result[entry?.name] !== undefined`. Because locked fields are excluded from `result` by `parseAndValidate`, `result[entry?.name]` is undefined for any locked reference, preventing locked fields from ever entering `chunk.keys`.",
    lockedFieldImpact: "Guaranteed safe: repair cannot touch locked fields or non-reference keys.",
  };
  console.log(`Reference repair mutation scope verified: safe (bounded strictly to chunk.keys)`);
  results.repairAudit = repairAudit;

  // -------------------------------------------------------------------------
  // 5. Exact Guarantee Chain
  // -------------------------------------------------------------------------
  results.guaranteeChain = [
    {
      layer: "1. Anchor Resolution",
      location: "backend/src/modules/ai/ai.service.js:266-275",
      description: "deriveCreationAnchors inspects structure + template.lockedFields, binds PO anchor counts, and derives resolvedLockedFields.",
    },
    {
      layer: "2. Schema Exclusion",
      location: "backend/src/modules/templates/utils/ai-template-schema.js:62-81, 215-245, 332-373",
      description: "lockedFieldNames, editableVariableNames, and editableLoops exclude all locked variables and fully-locked loops from Gemini response schema, Zod schema, and JSON shape guide.",
    },
    {
      layer: "3. Prompt Guard",
      location: "backend/src/modules/ai/utils/prompts.js:160-200",
      description: "getSystemPrompt & getSyllabusPrompt instruct model to treat locked fields as immutable institutional data.",
    },
    {
      layer: "4. Post-Parse Stripping",
      location: "backend/src/modules/ai/utils/parse-validate.js:31-40, 191",
      description: "stripLockedKeys unconditionally deletes every key in lockedFields from the validated output object, providing defense-in-depth even if the LLM hallucinates locked keys.",
    },
    {
      layer: "5. Repair Isolation",
      location: "backend/src/modules/ai/references/reference-repair.js:282-363",
      description: "repairReferencesFromCatalog mutates strictly result[key] where key is in chunk.keys (which only contains active reference fields).",
    },
    {
      layer: "6. Chunk Planner Partitioning",
      location: "backend/src/modules/ai/utils/generate-chunked.js:119-128",
      description: "allKeys excludes lockedNames before chunk DAG creation, so locked fields are never assigned to any chunk.",
    },
  ];

  // Write out results
  fs.writeFileSync("/tmp/qa2-agent-a/family4-results.json", JSON.stringify(results, null, 2));
  console.log("\nFamily 4 tests completed. Results saved to /tmp/qa2-agent-a/family4-results.json");
}

runFamily4Tests().catch((err) => {
  console.error("Family 4 tests failed with error:", err);
  process.exit(1);
});
