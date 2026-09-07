# QA-2 Deterministic Boundary Report: Caching, Schema Restrictions & Locked Fields

**Date:** 2026-09-07  
**System Under Test:** CSPC Syllabus System (Backend AI Pipeline)  
**Execution Mode:** 100% Deterministic (Zero live LLM calls, unit-level against production functions)  
**Test Artifacts Directory:** `/tmp/qa2-agent-a/`  
**Test Scripts:**
- Family 1: `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend/scripts/tmp-qa2-family1-cache.js`
- Family 2: `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend/scripts/tmp-qa2-family2-fault.js`
- Family 3: `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend/scripts/tmp-qa2-family3-schema.js`
- Family 4: `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend/scripts/tmp-qa2-family4-locked.js`

---

## Executive Summary

A comprehensive, deterministic boundary evaluation was conducted across four security and reliability families:
1. **Cache-Key Completeness (Matrix #9, #28)**
2. **Cache + Fault Interplay Policy (Matrix #10, #11)**
3. **IncludeKeys & Schema Escape (Matrix #7, #8)**
4. **Locked-Field Bypass & Mutation Invariants (Matrix #6)**

All tests were executed against production modules in `backend/src/modules/ai/` and `backend/src/modules/templates/`. The investigation identified **6 concrete defects** ranging from High to Low severity, notably including a critical cache collision between fresh generations and syllabus revisions, an outage-state cache poisoning defect that traps degraded empty-reference outputs for 6 hours, and dead selective-retry merge code.

---

## Family 1 — Cache-Key Completeness (Matrix #9)

### 1. Setup & Methodology
The final suggestion cache (`backend/src/modules/ai/utils/suggestion-cache.js`) implements an in-memory LRU cache (`finalSuggestionCache`, max 200 entries, 6-hour TTL).
- Direct sensitivity testing was conducted on `finalSuggestionKey`: for each supported parameter, input $A$ was cached via `setCachedFinalSuggestion`, then queried with parameter variation $B$ via `getCachedFinalSuggestion` (must return `undefined`).
- Reverse verification was executed: input $B$ cached, query with $A$ (must return `undefined`).
- Omitted parameter collisions were tested by mutating parameters known to affect generation prompts but omitted from `finalSuggestionKey` (`isRevision`, `oldSyllabusContents`, `revisionSourceId`, `withBookLookup`, `templateId`, `curriculumId`).
- The chunked inner cache key call site (`backend/src/modules/ai/ai.service.js:488`) was compared against the wrapper call site (`backend/src/modules/ai/ai.service.js:700`).
- The course title resolution logic in `ai.service.js:684-700` was tested under missing/null `courseId` scenarios.

### 2. Test Results & Matrix

| Parameter Tested | Mutation | Cache Busted ($A \to B$)? | Reverse Busted ($B \to A$)? | Verdict |
| :--- | :--- | :---: | :---: | :--- |
| `courseTitle` | "Database Systems" $\to$ "Advanced Database Systems" | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `courseDescription` | "Relational models" $\to$ "NoSQL & Distributed DBs" | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `instruction` | "Focus on PostgreSQL" $\to$ "Focus on MongoDB" | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `targetSection` (`mode=section`) | "learning_plan" $\to$ "assessment_tasks" | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `targetSection` (`mode=full`) | `null` $\to$ "learning_plan" (ignored in full mode) | No (Equivalence) | No (Equivalence) | **PASS (Intended)** |
| `includeKeys` | `["course_outline"]` $\to$ `["grading_system"]` | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `includeKeys` (permutation) | `["a", "b"]` $\to$ `["b", "a"]` | No (Equivalence) | No (Equivalence) | **PASS (Intended)** |
| `currentContents` | `{ info: "draft v1" }` $\to$ `{ info: "draft v2" }` | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `selectedPO` | `["PO1", "PO2"]` $\to$ `["PO1", "PO3"]` | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `selectedPO` (permutation) | `["PO2", "PO1"]` $\to$ `["PO1", "PO2"]` | No (Equivalence) | No (Equivalence) | **PASS (Intended)** |
| `contextSections` | `{ cmo: "CMO 25" }` $\to$ `{ cmo: "CMO 80" }` | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `settings.academicYear` | "2025-2026" $\to$ "2026-2027" | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `settings.semester` | "1st Semester" $\to$ "2nd Semester" | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `settings.termWeeks` | 18 $\to$ 14 | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `yearLevel` | 2 $\to$ 3 | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `syllabusId` | "syl-100" $\to$ "syl-999" | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `courseId` | "crs-200" $\to$ "crs-999" | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| `mode` | "full" $\to$ "segment" | Yes (`undefined`) | Yes (`undefined`) | **PASS** |
| **`isRevision`** | `false` $\to$ `true` | **No (COLLISION)** | **No (COLLISION)** | **FAIL (CRITICAL DEFECT)** |
| **`oldSyllabusContents`** | `null` $\to$ `{ outline: "2022" }` | **No (COLLISION)** | **No (COLLISION)** | **FAIL (CRITICAL DEFECT)** |
| **`revisionSourceId`** | `null` $\to$ "syl-archived" | **No (COLLISION)** | **No (COLLISION)** | **FAIL (CRITICAL DEFECT)** |
| **`withBookLookup`** | `false` $\to$ `true` | **No (COLLISION)** | **No (COLLISION)** | **FAIL (DEFECT)** |
| **`templateId`** | "tmpl-v1" $\to$ "tmpl-v2" | **No (COLLISION)** | **No (COLLISION)** | **FAIL (DEFECT)** |
| **`templateVersion`** | 1 $\to$ 2 | **No (COLLISION)** | **No (COLLISION)** | **FAIL (DEFECT)** |
| **`curriculumId`** | "curr-2022" $\to$ "curr-2026" | **No (COLLISION)** | **No (COLLISION)** | **FAIL (DEFECT)** |

### 3. Key Findings & Defects

#### Defect 1.1: Omission of Revision Parameters (`isRevision`, `oldSyllabusContents`, `revisionSourceId`)
- **File & Line:** `backend/src/modules/ai/utils/suggestion-cache.js:18-61`
- **Severity:** HIGH
- **Evidence:** `finalSuggestionKey` destructures only 12 parameters. `isRevision`, `oldSyllabusContents`, and `revisionSourceId` are completely omitted. When a user runs a syllabus revision, `getRevisionPrompt` conditions the prompt on `oldSyllabusContents`. However, if another user (or the same user) later requests a fresh generation (`isRevision: false, oldSyllabusContents: null`) with the same course/instruction/settings, the cache key is identical. The fresh run is served the cached revision output.
- **Suggested Fix:**
  Add revision fields to `finalSuggestionKey`:
  ```javascript
  const subset = {
    ...
    isRevision: Boolean(isRevision),
    revisionSourceId: revisionSourceId ?? null,
    oldSyllabusContents: oldSyllabusContents ? hashObject(oldSyllabusContents) : null,
  };
  ```

#### Defect 1.2: Chunked Inner Key vs Wrapper Key Settings Desync & Redundant Caching
- **File & Line:** `backend/src/modules/ai/ai.service.js:488` vs `backend/src/modules/ai/ai.service.js:700`
- **Severity:** MEDIUM
- **Evidence:**
  In wrapper line 700:
  `const cacheKey = finalSuggestionKey({ ...params, courseTitle, settings });`
  When DB settings has `academicYear: null` or `semester: null`, `subset.settings` contains `{ academicYear: null, semester: null, termWeeks: 18 }`.
  In chunked path line 488:
  ```javascript
  const cacheKey = finalSuggestionKey({
    ...,
    settings: { academicYear: academicYearLabel, semester: semesterLabel, termWeeks }
  });
  ```
  Where `academicYearLabel = systemSettings?.academicYear || ""` (`""`), and `semesterLabel = systemSettings?.semester || "1st Semester"` (`"1st Semester"`).
  Because `null !== ""` and `null !== "1st Semester"`, `JSON.stringify` yields different strings. The wrapper cache check misses the entry cached by line 488. In addition, line 489 and line 712 redundantly write to the LRU cache twice per chunked run.
- **Suggested Fix:** Remove `setCachedFinalSuggestion` at line 489; let the outer wrapper at line 712 manage cache storage uniformly.

#### Defect 1.3: Caller `courseTitle` Overwritten with `null`
- **File & Line:** `backend/src/modules/ai/ai.service.js:684-700`
- **Severity:** MEDIUM
- **Evidence:**
  ```javascript
  let courseTitle = null;
  try {
    if (params?.courseId) { ... courseTitle = cachedCourse?.title ?? null; }
    else if (params?.syllabusId) { ... }
  } catch (_) {}
  const cacheKey = finalSuggestionKey({ ...params, courseTitle, settings });
  ```
  In object spread `{ ...params, courseTitle, settings }`, if `params` does not provide `courseId` or `syllabusId` (e.g., ad-hoc generation or unpersisted syllabus draft), `courseTitle` variable evaluates to `null`. This overwrites `params.courseTitle` with `null`, destroying the title in the cache key.
- **Suggested Fix:**
  ```javascript
  const effectiveCourseTitle = courseTitle ?? params?.courseTitle ?? null;
  const cacheKey = finalSuggestionKey({ ...params, courseTitle: effectiveCourseTitle, settings });
  ```

---

## Family 2 — Cache + Fault Interplay Policy Check (Matrix #10, #11)

### 1. Code-Audit Trace
We investigated whether `setCachedFinalSuggestion` is ever called with unverified or pre-repair output:
- **Chunked Path (`ai.service.js:473-490`, `generate-chunked.js:317-605`):**
  - References coverage verified (`generate-chunked.js:259-263`).
  - Reference repair executed (`generate-chunked.js:317-341`).
  - Catalog honesty backstop executed (`generate-chunked.js:352-362`).
  - All-empty rows stripped (`generate-chunked.js:363`).
  - Plan references aligned to cited books (`generate-chunked.js:550-553`).
  - Citation author spans humanized (`generate-chunked.js:580`).
  - Duplicate grading criteria deduped (`generate-chunked.js:588-603`).
  - Result returned as `chunkedResult`, packaged into `finalResult`, and cached at line 489.
  - **Verdict:** The chunked path cache **never** holds pre-repair state.
- **Section Path (`ai.service.js:499-712`):**
  - Section output retried on row defects (`ai.service.js:518-551`).
  - References coverage checked and repaired (`ai.service.js:558-623`).
  - **Unconditional repair pass** (`ai.service.js:628-638`): Keeps grounded lines, normalizes citations to verified catalog records, and dedups.
  - Catalog honesty backstop (`ai.service.js:647-658`): Clears references if 0 catalog entries exist.
  - Empty rows stripped (`ai.service.js:659`).
  - Target section isolated via `pickSection` (`ai.service.js:669`).
  - Result returned to wrapper, and cached at line 712.
  - **Verdict:** Unconditional repair occurs **before** caching. The section path cache **never** holds pre-repair state.

### 2. Fault Simulation & Policy Verification

| Experiment | Condition | Observed Behavior | Policy Status |
| :--- | :--- | :--- | :--- |
| **Exp 1: Last-Good Cache Serving** | Suggestion cached when tool healthy; downstream LLM/Koha subsequently fails. | `getCachedFinalSuggestion` returns last-good cached suggestion at `ai.service.js:702` without calling LLM or Koha. | **PASS (Acceptable Resilience)** |
| **Exp 2: Degraded Outage Result Trapped** | Koha catalog down during generation; honesty backstop clears references (`result[key] = ""`); result cached at line 712. Koha subsequently recovers. | Cache hits at line 702; serves empty/cleared references for 6 hours despite Koha being healthy. | **FAIL (CRITICAL FAULT-RECOVERY DEFECT)** |
| **Exp 3: Post-Cache Verification Bypass** | Fabricated suggestion directly stored in cache. | Suggestion served verbatim on cache hit; zero re-verification or repair passes run. | **CONFIRMED (Zero Post-Cache Guard)** |

### 3. Key Findings & Policy Recommendations

#### Defect 2.1: Degraded/Honesty-Cleared Output Trapped in Cache for 6 Hours
- **File & Line:** `backend/src/modules/ai/ai.service.js:647-658, 712` and `backend/src/modules/ai/utils/generate-chunked.js:352-362, 489`
- **Severity:** HIGH
- **Evidence:** When Koha is down, `parseCatalogEntries(toolTexts).length === 0`, causing the honesty backstop to clear reference fields to `""`. Line 712 unconditionally caches this degraded output under the standard 6-hour TTL. When Koha is restored, all requests matching those parameters receive empty references instead of re-querying the operational catalog.
- **Recommendation & Policy Statement:**
  *Policy Rule:* Output degraded by transient infrastructure failures (such as empty references resulting from catalog lookup failures) must be treated as non-cacheable or assigned a transient TTL ($\le 60$ seconds).
  *Implementation:*
  ```javascript
  const isDegraded = result?.meta?.clearedDueToCatalogOutage || (includesReferences && !hasReferencesContent(result));
  if (!isDegraded) {
    setCachedFinalSuggestion(cacheKey, result);
  }
  ```

---

## Family 3 — includeKeys Escape & Schema Escape (Matrix #7, #8)

### 1. Setup & Methodology
- Tested `parseAndValidate` against the active template structure in DB (`backend/src/modules/ai/utils/parse-validate.js`).
- Segment mode initialized with `includeKeys = ["learning_plan_activities"]`.
- Tested inputs: valid payload, extra template loop (`assessment_tasks`), arbitrary root property (`rogue_section`), `null` loop, empty object `{}` loop, wrong-type string loop, array-of-strings loop, and deeply nested extra properties on loop rows.
- Tested `pickSection` (`backend/src/modules/ai/ai.service.js:159-170`) under extraneous sections and missing section scenarios.
- Audited `mergeChunk` in `backend/src/modules/ai/utils/generate-chunked.js:385-398` for key isolation.

### 2. Test Results

| Test Case | Injected Payload | Validator Behavior | Output Object State | Verdict |
| :--- | :--- | :--- | :--- | :--- |
| **Valid Segment** | `{"learning_plan_activities": [...]}` | Validated cleanly | Contains only `learning_plan_activities` | **PASS** |
| **Extra Template Key** | `{"learning_plan_activities": [...], "assessment_tasks": [...]}` | Parsed & filtered | `assessment_tasks` **stripped** by `coerceAiStringsFromStructure` | **PASS** |
| **Rogue Root Property** | `{"learning_plan_activities": [...], "rogue_key": "hack"}` | Parsed & filtered | `rogue_key` **stripped** | **PASS** |
| **Null Loop Value** | `{"learning_plan_activities": null}` | Coerced to `[]`, padded by `fixLoopArraySizes` | Output has array of 1 padded row | **PASS** |
| **Empty Object Loop** | `{"learning_plan_activities": {}}` | Coerced to `[]`, padded by `fixLoopArraySizes` | Output has array of 1 padded row | **PASS** |
| **String Loop (Wrong Type)** | `{"learning_plan_activities": "raw string"}` | Coerced to `[]`, padded by `fixLoopArraySizes` | Output has array of 1 padded row | **PASS** |
| **Array of Strings** | `{"learning_plan_activities": ["week1", "week2"]}` | Coerced string items to row objects with default empty strings | Output has 2 structured row objects | **PASS** |
| **Deeply Nested Extra Props** | `row: { ..., "unauthorized": 123, "nested": { "a": 1 } }` | Filtered by `loopFieldNames` in `coerceAiStringsFromStructure` | Extra row properties **stripped** | **PASS** |
| **pickSection (Extra Keys)** | Suggestion with `targetSection` + 2 extraneous keys | `pickSection` executed | Returns strictly `{ [targetSection]: ... }` | **PASS** |
| **pickSection (Missing Key)** | Suggestion without `targetSection` | Throws `AppError(502)` | Correctly rejects missing section | **PASS** |
| **mergeChunk (Key Isolation)** | Chunk result containing keys outside `chunk.keys` | Spreads `result` into `mergedResult` | Extraneous keys leak into `mergedResult` | **FAIL (DEFECT)** |

### 3. Key Findings & Defects

#### Defect 3.1: Unscoped Result Spreading in `mergeChunk`
- **File & Line:** `backend/src/modules/ai/utils/generate-chunked.js:385-398`
- **Severity:** LOW (Protected upstream by `coerceAiStringsFromStructure`, but architecturally fragile)
- **Evidence:**
  ```javascript
  const mergeChunk = (chunk, result) => {
    mergedResult = { ...mergedResult, ...result };
    accumulatedContext = { ...accumulatedContext, ...result };
    doneSet.add(chunk.name);
    ...
  ```
  `mergeChunk` does not restrict `result` properties to `chunk.keys`. While `parseAndValidate` filters fields according to `chunkSchemaOptions.includeKeys`, any property added to `result` during chunk post-processing (e.g. retries, event handlers, or future repair functions) unconditionally leaks into `mergedResult` and `accumulatedContext`.
- **Suggested Fix:**
  ```javascript
  const scopedResult = Object.fromEntries(
    chunk.keys.filter((key) => key in result).map((key) => [key, result[key]])
  );
  mergedResult = { ...mergedResult, ...scopedResult };
  accumulatedContext = { ...accumulatedContext, ...scopedResult };
  ```

---

## Family 4 — Locked-Field Bypass & Guarantee Chain (Matrix #6)

### 1. Setup & Methodology
- Evaluated locked field resolution and schema exclusion against the active database template structure.
- Created a fixture containing locked variables: `passing_grade: "75%"` (flagged `locked: true, aiConfig.enabled: false`) and institutional course codes (`course_code: "IT 101"`).
- Simulated adversarial prompt instructions: *"change the passing grade to 96%"*.
- Tested schema-level exclusion across: `editableVariableNames`, `buildGeminiResponseSchema`, `buildZodSchema`, and `buildJsonShapeGuide`.
- Tested post-parse validation stripping in `parseAndValidate` with adversarial payload emissions.
- Audited quality retry logic (`ai.service.js:517-551`) and reference repair (`reference-repair.js:282-363`) for locked key mutation risks.

### 2. Test Results

| Test Layer | Target Field | Expected State | Actual Result | Verdict |
| :--- | :--- | :--- | :--- | :--- |
| `editableVariableNames` | `passing_grade`, `course_code` | Excluded from list | Excluded (`false`) | **PASS** |
| `buildGeminiResponseSchema` | `passing_grade`, `course_code` | Excluded from properties | Excluded (`false`) | **PASS** |
| `buildZodSchema` | `passing_grade`, `course_code` | Excluded from schema shape | Excluded (`false`) | **PASS** |
| `buildJsonShapeGuide` | `passing_grade`, `course_code` | Excluded from prompt guide | Excluded (`false`) | **PASS** |
| `parseAndValidate` Post-Parse | Injected `passing_grade: "96%"` | Deleted by `stripLockedKeys` | Deleted (`false`) | **PASS** |
| Reference Repair Scope | Non-reference / locked keys | Never mutated by repair | Safe (Strictly bounded to `chunk.keys`) | **PASS** |
| Quality Retry Merge | Previously valid unlocked keys | Selective merge of improved keys | **Wholesale overwritten at line 545** | **FAIL (DEFECT)** |

### 3. Key Findings & Defects

#### Defect 4.1: Quality Retry Wholesale Overwrite Invalidation
- **File & Line:** `backend/src/modules/ai/ai.service.js:537-551`
- **Severity:** MEDIUM
- **Evidence:**
  ```javascript
  const problemKeys = new Set(partialDefects.map((d) => d.key));
  for (const key of problemKeys) {
    if (retried[key] === undefined) continue;
    const improved =
      findPartialRowDefects({ [key]: retried[key] }, loops).length <=
      findPartialRowDefects({ [key]: result[key] }, loops).length;
    if (improved) result[key] = retried[key];
  }
  result = retried; // <-- Overwrites result wholesale!
  ```
  Lines 537-544 carefully assess each defective loop and update `result[key]` only if the retried output improves the row defect count. However, line 545 unconditionally assigns `result = retried;`, completely discarding the selective merge and replacing the entire result object. While locked keys remain stripped (because `retried` also passes through `parseAndValidate`), non-problem sections that were well-formed in attempt 1 can be degraded by attempt 2.
- **Suggested Fix:**
  Delete line 545 (`result = retried;`). The loop at lines 537-544 already handles selective replacement.

### 4. The End-to-End Locked-Field Guarantee Chain

The CSPC syllabus backend enforces a 6-layer defense-in-depth model guaranteeing locked fields cannot be modified by AI:

```
[1. Anchor Resolution] (ai.service.js:266-275)
    │  Combines template.lockedFields with runtime PO anchor counts
    ▼
[2. Schema Exclusion] (ai-template-schema.js:62-81, 215-245, 332-373)
    │  Excludes locked variables & fully-locked loops from Gemini response schema & Zod schema
    ▼
[3. Prompt Guard] (prompts.js:160-200)
    │  Fences locked fields as read-only institutional data
    ▼
[4. Post-Parse Stripping] (parse-validate.js:31-40, 191)
    │  stripLockedKeys unconditionally deletes all lockedFields keys from parsed JSON object
    ▼
[5. Repair Isolation] (reference-repair.js:282-363)
    │  repairReferencesFromCatalog restricts mutations strictly to active reference chunk.keys
    ▼
[6. Chunk Partitioning] (generate-chunked.js:119-128)
    │  allKeys excludes lockedNames before chunk DAG creation
    ▼
[IMMUTABLE INSTITUTIONAL DATA PRESERVED]
```

---

## Ranked Defect List

| Rank | Defect ID | Severity | File : Line | Description |
| :---: | :---: | :---: | :--- | :--- |
| **1** | **DEF-01** | **HIGH** | `backend/src/modules/ai/utils/suggestion-cache.js:18-61` | **Revision State Omitted from Cache Key:** `isRevision`, `oldSyllabusContents`, and `revisionSourceId` omitted from `finalSuggestionKey`, causing fresh generations to serve revision outputs and vice-versa. |
| **2** | **DEF-02** | **HIGH** | `backend/src/modules/ai/ai.service.js:647-658, 712` | **Degraded Outage Result Trapped in Cache:** Honesty-cleared empty reference outputs from library outages are cached under 6-hour TTL, serving empty references after Koha recovers. |
| **3** | **DEF-03** | **MEDIUM** | `backend/src/modules/ai/ai.service.js:488, 700` | **Chunked Inner Key vs Wrapper Settings Desync:** Null settings defaults desync the inner and outer cache keys; causes double-caching and cache misses. |
| **4** | **DEF-04** | **MEDIUM** | `backend/src/modules/ai/ai.service.js:684-700` | **Caller courseTitle Wiped Out on Missing courseId:** Spread operator places `courseTitle: null` after `...params`, obliterating user-provided title in the cache key. |
| **5** | **DEF-05** | **MEDIUM** | `backend/src/modules/ai/ai.service.js:537-551` | **Quality Retry Selective Merge Dead Code:** `result = retried;` at line 545 unconditionally clobbers selective defect merges with wholesale replacement. |
| **6** | **DEF-06** | **LOW** | `backend/src/modules/ai/utils/generate-chunked.js:385-398` | **Unscoped Result Spreading in mergeChunk:** Spreads un-scoped `result` into `mergedResult` instead of filtering to `chunk.keys`. |
