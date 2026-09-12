"use strict";

const { config } = require("dotenv");
const path = require("path");
config({ path: path.resolve(__dirname, "../.env") });

const ROOT = path.resolve(__dirname, "../src");
const fs = require("fs");
const {
  finalSuggestionKey,
  getCachedFinalSuggestion,
  setCachedFinalSuggestion,
} = require(`${ROOT}/modules/ai/generation/suggestion-cache`);

async function runFamily1Tests() {
  const results = {
    family: "Family 1 — Cache-Key Completeness & Chunked Inner-Key Audit",
    timestamp: new Date().toISOString(),
    parameterSensitivityTests: [],
    omittedParametersTests: [],
    innerKeyVsWrapperAudit: {},
    courseTitleResolutionAudit: {},
  };

  console.log("=================================================================");
  console.log("FAMILY 1: CACHE-KEY SENSITIVITY & INNER-KEY AUDIT (DETERMINISTIC)");
  console.log("=================================================================\n");

  const baseInputA = {
    syllabusId: "syl-100",
    courseId: "crs-200",
    courseTitle: "Database Systems",
    courseDescription: "Relational models and SQL",
    mode: "full",
    targetSection: null,
    includeKeys: ["course_outline", "learning_outcomes"],
    currentContents: { info: "draft v1" },
    instruction: "Focus on PostgreSQL",
    yearLevel: 2,
    selectedPO: ["PO1", "PO2"],
    contextSections: { cmo: "CMO 25" },
    settings: { academicYear: "2025-2026", semester: "1st Semester", termWeeks: 18 },
  };

  const variations = [
    {
      param: "courseTitle",
      desc: "Course title modified",
      mutate: (base) => ({ ...base, courseTitle: "Advanced Database Systems" }),
    },
    {
      param: "courseDescription",
      desc: "Course description modified",
      mutate: (base) => ({ ...base, courseDescription: "NoSQL and Distributed DBs" }),
    },
    {
      param: "instruction",
      desc: "Instruction prompt modified",
      mutate: (base) => ({ ...base, instruction: "Focus on MongoDB and Redis" }),
    },
    {
      param: "targetSection (mode=section)",
      desc: "targetSection modified when mode=section",
      baseOverride: { mode: "section", targetSection: "learning_plan" },
      mutate: (base) => ({ ...base, targetSection: "assessment_tasks" }),
    },
    {
      param: "targetSection (mode=full)",
      desc: "targetSection modified when mode=full (should be ignored by design)",
      mutate: (base) => ({ ...base, targetSection: "learning_plan" }),
      expectSameKey: true,
    },
    {
      param: "includeKeys",
      desc: "includeKeys modified",
      mutate: (base) => ({ ...base, includeKeys: ["grading_system"] }),
    },
    {
      param: "includeKeys (order only)",
      desc: "includeKeys array permutation (same items, different order)",
      mutate: (base) => ({ ...base, includeKeys: ["learning_outcomes", "course_outline"] }),
      expectSameKey: true, // Normalized by sort()
    },
    {
      param: "currentContents",
      desc: "currentContents payload modified",
      mutate: (base) => ({ ...base, currentContents: { info: "draft v2 with extra sections" } }),
    },
    {
      param: "selectedPO",
      desc: "selectedPO array modified",
      mutate: (base) => ({ ...base, selectedPO: ["PO1", "PO3"] }),
    },
    {
      param: "selectedPO (order only)",
      desc: "selectedPO array permutation (same items, different order)",
      mutate: (base) => ({ ...base, selectedPO: ["PO2", "PO1"] }),
      expectSameKey: true, // Normalized by sort()
    },
    {
      param: "contextSections",
      desc: "contextSections payload modified",
      mutate: (base) => ({ ...base, contextSections: { cmo: "CMO 80 Revised" } }),
    },
    {
      param: "settings.academicYear",
      desc: "settings.academicYear modified",
      mutate: (base) => ({
        ...base,
        settings: { ...base.settings, academicYear: "2026-2027" },
      }),
    },
    {
      param: "settings.semester",
      desc: "settings.semester modified",
      mutate: (base) => ({
        ...base,
        settings: { ...base.settings, semester: "2nd Semester" },
      }),
    },
    {
      param: "settings.termWeeks",
      desc: "settings.termWeeks modified",
      mutate: (base) => ({
        ...base,
        settings: { ...base.settings, termWeeks: 14 },
      }),
    },
    {
      param: "yearLevel",
      desc: "yearLevel modified",
      mutate: (base) => ({ ...base, yearLevel: 3 }),
    },
    {
      param: "syllabusId",
      desc: "syllabusId modified",
      mutate: (base) => ({ ...base, syllabusId: "syl-999" }),
    },
    {
      param: "courseId",
      desc: "courseId modified",
      mutate: (base) => ({ ...base, courseId: "crs-999" }),
    },
    {
      param: "mode",
      desc: "mode modified from full to segment",
      mutate: (base) => ({ ...base, mode: "segment" }),
    },
  ];

  console.log("--- 1. Parameter Sensitivity Matrix (Cache Busted vs Hit) ---");
  for (let i = 0; i < variations.length; i++) {
    const v = variations[i];
    // Use unique syllabusId for this test case so prior cache entries don't interfere
    const testBaseA = {
      ...(v.baseOverride ? { ...baseInputA, ...v.baseOverride } : { ...baseInputA }),
      syllabusId: `syl-test-param-${i}`,
    };
    const testBaseB = v.mutate(testBaseA);

    const keyA = finalSuggestionKey(testBaseA);
    const keyB = finalSuggestionKey(testBaseB);
    const keyIdentical = keyA === keyB;

    // Sub-test 1: Cache A, request B
    const dummyResultA = { tag: `resultA-${i}`, param: v.param };
    setCachedFinalSuggestion(keyA, dummyResultA);
    const fetchBAfterA = getCachedFinalSuggestion(keyB);

    // Sub-test 2 (Reverse): Cache B (under fresh syllabusId), request A
    const revBaseA = {
      ...(v.baseOverride ? { ...baseInputA, ...v.baseOverride } : { ...baseInputA }),
      syllabusId: `syl-rev-param-${i}`,
    };
    const revBaseB = v.mutate(revBaseA);
    const revKeyA = finalSuggestionKey(revBaseA);
    const revKeyB = finalSuggestionKey(revBaseB);

    const dummyResultB = { tag: `resultB-${i}`, param: v.param };
    setCachedFinalSuggestion(revKeyB, dummyResultB);
    const fetchAAfterB = getCachedFinalSuggestion(revKeyA);

    let pass = false;
    let verdict = "";
    if (v.expectSameKey) {
      // Intended equivalence (e.g. array sort normalization)
      pass = keyIdentical && fetchBAfterA?.tag === dummyResultA.tag && fetchAAfterB?.tag === dummyResultB.tag;
      verdict = pass ? "PASS (Equivalence Preserved)" : "FAIL (Unexpected bust)";
    } else {
      // Must bust cache
      pass = !keyIdentical && fetchBAfterA === undefined && fetchAAfterB === undefined;
      verdict = pass ? "PASS (Cache Busted)" : "FAIL (STALE CACHE HIT / COLLISION)";
    }

    console.log(`[${pass ? "PASS" : "FAIL"}] ${v.param.padEnd(28)}: ${verdict}`);
    results.parameterSensitivityTests.push({
      param: v.param,
      description: v.desc,
      expectedToBust: !v.expectSameKey,
      keyIdentical,
      fetchBAfterACached: fetchBAfterA ? fetchBAfterA.tag : "undefined",
      fetchAAfterBCached: fetchAAfterB ? fetchAAfterB.tag : "undefined",
      pass,
    });
  }

  // -------------------------------------------------------------------------
  // 2. Omitted Critical Parameters (Matrix #9 + #28)
  // -------------------------------------------------------------------------
  console.log("\n--- 2. Omitted Parameter Collision Test (Revision, Template, Curriculum) ---");
  const omittedParams = [
    {
      param: "isRevision (false -> true)",
      desc: "Fresh generation vs Revision generation with same core parameters",
      inputA: { ...baseInputA, isRevision: false },
      inputB: { ...baseInputA, isRevision: true },
    },
    {
      param: "oldSyllabusContents (null -> object)",
      desc: "Revision base content present vs absent",
      inputA: { ...baseInputA, oldSyllabusContents: null },
      inputB: { ...baseInputA, oldSyllabusContents: { course_outline: "Old 2022 outline" } },
    },
    {
      param: "revisionSourceId (null -> id)",
      desc: "Revision source ID present vs absent",
      inputA: { ...baseInputA, revisionSourceId: null },
      inputB: { ...baseInputA, revisionSourceId: "syl-archived-2023" },
    },
    {
      param: "withBookLookup (false -> true)",
      desc: "Book lookup toggle enabled vs disabled",
      inputA: { ...baseInputA, withBookLookup: false },
      inputB: { ...baseInputA, withBookLookup: true },
    },
    {
      param: "templateId (tmpl-v1 -> tmpl-v2)",
      desc: "Template ID changed in DB",
      inputA: { ...baseInputA, templateId: "tmpl-v1" },
      inputB: { ...baseInputA, templateId: "tmpl-v2" },
    },
    {
      param: "templateVersion (1 -> 2)",
      desc: "Template version bumped",
      inputA: { ...baseInputA, templateVersion: 1 },
      inputB: { ...baseInputA, templateVersion: 2 },
    },
    {
      param: "curriculumId (curr-2022 -> curr-2026)",
      desc: "Curriculum version changed",
      inputA: { ...baseInputA, curriculumId: "curr-2022" },
      inputB: { ...baseInputA, curriculumId: "curr-2026" },
    },
  ];

  for (const op of omittedParams) {
    const keyA = finalSuggestionKey(op.inputA);
    const keyB = finalSuggestionKey(op.inputB);
    const collision = keyA === keyB;

    setCachedFinalSuggestion(keyA, { tag: "resultA", param: op.param });
    const servedStale = getCachedFinalSuggestion(keyB);

    console.log(`[COLLISION: ${collision ? "CRITICAL DEFECT" : "NO"}] ${op.param.padEnd(36)} -> Collision: ${collision}, Stale Served: ${servedStale ? servedStale.tag : "none"}`);
    results.omittedParametersTests.push({
      param: op.param,
      description: op.desc,
      collision,
      staleServed: !!servedStale,
      severity: collision ? "HIGH" : "INFO",
    });
  }

  // -------------------------------------------------------------------------
  // 3. Inner Key (~ai.service.js:488) vs Wrapper Key (~ai.service.js:700) Audit
  // -------------------------------------------------------------------------
  console.log("\n--- 3. Chunked Inner Key vs Wrapper Key Audit ---");
  // Let's inspect the exact call in ai.service.js line 488 vs line 700:
  // Wrapper line 700:
  //   const cacheKey = finalSuggestionKey({ ...params, courseTitle, settings });
  // Chunked inner line 488:
  //   const cacheKey = finalSuggestionKey({ syllabusId, mode, targetSection, includeKeys, currentContents, instruction, courseId, courseDescription, courseTitle: course?.title ?? null, yearLevel, selectedPO, contextSections, settings: { academicYear: academicYearLabel, semester: semesterLabel, termWeeks } });
  
  // Test case 1: DB settings where academicYear is null or ""
  // When prisma returns systemSettings with academicYear: "" (or null)
  const dbSettingsWithNullYear = { academicYear: null, semester: null, termWeeks: 18 };
  
  // Wrapper logic (line 678, 700):
  const wrapperKeyNullSettings = finalSuggestionKey({
    ...baseInputA,
    settings: dbSettingsWithNullYear,
  });

  // Inner chunked logic (line 331-333, 488):
  const termWeeksInner = Number(dbSettingsWithNullYear && dbSettingsWithNullYear.termWeeks) || 18;
  const semesterLabelInner = (dbSettingsWithNullYear && dbSettingsWithNullYear.semester) || "1st Semester";
  const academicYearLabelInner = (dbSettingsWithNullYear && dbSettingsWithNullYear.academicYear) || "";
  const innerKeyNullSettings = finalSuggestionKey({
    ...baseInputA,
    settings: {
      academicYear: academicYearLabelInner,
      semester: semesterLabelInner,
      termWeeks: termWeeksInner,
    },
  });

  const keysMatchOnNull = wrapperKeyNullSettings === innerKeyNullSettings;
  console.log(`Inner vs Wrapper Key Match when DB semester/academicYear is null: ${keysMatchOnNull ? "MATCH" : "MISMATCH (DESYNC DEFECT)"}`);
  console.log(`  Wrapper settings subset: ${JSON.stringify(JSON.parse(wrapperKeyNullSettings).settings)}`);
  console.log(`  Inner   settings subset: ${JSON.stringify(JSON.parse(innerKeyNullSettings).settings)}`);

  // Test case 2: Double-caching redundancy & desync in chunked path
  results.innerKeyVsWrapperAudit = {
    wrapperKeySettingsWhenNull: JSON.parse(wrapperKeyNullSettings).settings,
    innerKeySettingsWhenNull: JSON.parse(innerKeyNullSettings).settings,
    keysMatchOnNull,
    doubleCachingBehavior: "In chunked mode, setCachedFinalSuggestion is invoked TWICE: once at line 489 with inner key, then at line 712 with wrapper key.",
    risk: keysMatchOnNull
      ? "Redundant map writes with identical key."
      : "Cache pollution: two different keys stored for identical run; cache lookup in wrapper misses inner key if settings had null fallbacks.",
  };

  // -------------------------------------------------------------------------
  // 4. Course Title Resolution Defect in ai.service.js
  // -------------------------------------------------------------------------
  console.log("\n--- 4. Course Title Resolution Audit in ai.service.js ---");
  // Look at lines 684-700 in ai.service.js:
  // let courseTitle = null;
  // try {
  //   if (params?.courseId) {
  //     const cachedCourse = await prisma.courses.findUnique(...);
  //     courseTitle = cachedCourse?.title ?? null;
  //   } else if (params?.syllabusId) {
  //     ...
  //   }
  // } catch (_) {}
  // const cacheKey = finalSuggestionKey({ ...params, courseTitle, settings });
  
  // Vulnerability: What if caller passes params with a courseTitle, but WITHOUT courseId or syllabusId?
  const callerPassedTitle = "Custom Operating Systems Title";
  const paramsWithoutCourseId = {
    courseTitle: callerPassedTitle,
    courseDescription: "OS concepts",
    instruction: "Focus on Unix",
  };
  // Simulating lines 684-700:
  let resolvedCourseTitle = null; // courseId & syllabusId missing
  const resultingParamsPassedToKey = { ...paramsWithoutCourseId, courseTitle: resolvedCourseTitle, settings: null };
  const generatedKeyObj = JSON.parse(finalSuggestionKey(resultingParamsPassedToKey));

  const titleWipedOut = generatedKeyObj.courseTitle === null;
  console.log(`When caller passes courseTitle without courseId/syllabusId:`);
  console.log(`  Input courseTitle: "${callerPassedTitle}"`);
  console.log(`  Key   courseTitle: ${JSON.stringify(generatedKeyObj.courseTitle)}`);
  console.log(`  Defect confirmed (courseTitle overwritten with null): ${titleWipedOut}`);

  results.courseTitleResolutionAudit = {
    callerPassedTitle,
    keyCourseTitle: generatedKeyObj.courseTitle,
    titleWipedOut,
    codeLocation: "backend/src/modules/ai/ai.service.js:684-700",
    defect: "Object spread `{ ...params, courseTitle, settings }` places resolved `courseTitle` after `...params`. If `params.courseId` is null/missing (e.g. ad-hoc generation or new course creation before DB commit), `courseTitle` variable is `null`, obliterating `params.courseTitle`.",
  };

  // Write out results
  fs.writeFileSync("/tmp/qa2-agent-a/family1-results.json", JSON.stringify(results, null, 2));
  console.log("\nFamily 1 tests completed. Results saved to /tmp/qa2-agent-a/family1-results.json");
}

runFamily1Tests().catch((err) => {
  console.error("Family 1 tests failed with error:", err);
  process.exit(1);
});
