# §114 — Citation unification, Phase 0 trace and gate table (2026-11-25)

Pre-design artifact. Read-only. Repo `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`, HEAD `4ba79453` (verified in this worktree **and** parent `/home/agaseeyyy/Documents/projects/personal/syllabus-system`, branch `main`). Backend `:5000` PID 115140 runs this line's build. DB `syllabus_catalog_prod_clone_20261103`.

Evidence first: `test-records/legacy-sweep-check/REPORT.md`, `test-records/refill-refs-diagnosis/REPORT.md`, `test-records/adaptiverank/REPORT.md`, `test-records/concept-tier/REPORT.md`. Nothing in this phase re-derives those reports.

---

## 0.1 The scope/capability gates, quoted

### Catalog-assisted decision (capability + scope)

| Condition | Verbatim | file:line |
|---|---|---|
| Chunked entry gate | `if (wholeFullGeneration \|\| coordinatedGeneration) { … generateFullChunked({ … coordinateSchedule: wholeFullGeneration \|\| coordinatedGeneration, … }) }` | `ai.service.js:1620-1665` |
| `coordinateSchedule` default | `coordinateSchedule = !includeKeys` | `generate-chunked.js:93` |
| Coordinated full | `const coordinatedFull = coordinateSchedule && hasCitationPlan;` | `generate-chunked.js:179` |
| Capability | `const blocksMayLookup = coordinatedFull && Boolean(tools?.lookupBook) && Boolean(lookupSubject);` | `generate-chunked.js:217` |
| Planner flag | `catalogAssisted: blocksMayLookup` | `generate-chunked.js:952` |
| Planner side | `const catalogAssisted = Boolean(options.catalogAssisted) && !options.selectedBooks;` | `topic-citation-planner.js:948` |
| Assisted phases | `const phases = catalogAssisted ? [] : stages.flatMap(…)` | `topic-citation-planner.js:1430-1432` |

`includeKeys` (segment/section) ⇒ `coordinateSchedule=false` ⇒ `catalogAssisted=false`. This is a SCOPE decision that today also strips the assisted rescue chain.

### Single-call path (the §108 fill card's path)

`await planSectionReferenceCitations(result, structure, { … scopedRowIndices: requestStrategy?.scopedRowIndices ?? null, … })` — `ai.service.js:1839-1858`. It never passes `catalogAssisted`.

The empty-instruction gate (the verified defect's root cause):

```js
// ai.service.js:1853-1857
...(mode !== "full" && !instruction?.trim() && !singleCallPriorityIds.length &&
  !exclusiveBooks ? { emptyInstructionSegment: true } : {}),
```

The §108 card sends a **non-empty** prose instruction ("Fill every empty cell in Course Outcomes, Learning Plan … without changing existing content."), so `emptyInstructionSegment` is false.

### Week-gap / relaxed eligibility (planner)

```js
// topic-citation-planner.js:1128-1131
const noSelectionWeekAdd = options.noSelectionWeekAdd === true && !exclusiveBooks && priorityBookIds.size === 0;
const weekGapApplicable = (catalogAssisted && !options.selectedBooks) || noSelectionWeekAdd;
if (weekScope && weekGapApplicable && !annotationTransportMissing &&
  String(weekGapFlag).toLowerCase() !== "false" && !assessmentExhausted()) { … }
```

`noSelectionWeekAdd` is set by reference-postprocess:

```js
// reference-postprocess.js:1150-1154
noSelectionWeekAdd: !catalogAssisted && !exclusiveBooks && priorityBookIds.length === 0 &&
  Boolean(effectiveScopedRows?.length),
```

and `effectiveScopedRows` is derived from saved-empty reference cells **only** when:

```js
// reference-postprocess.js:1090-1097
const explicitScopedRows = scopedRowIndices?.[loop.name];
const effectiveScopedRows = Array.isArray(explicitScopedRows) && explicitScopedRows.length
  ? explicitScopedRows
  : emptyInstructionSegment && loop.semantic?.role === "learning_plan" &&
    !exclusiveBooks && priorityBookIds.length === 0
    ? deriveEmptyInstructionSegmentRows({ … })
    : null;
```

`deriveEmptyInstructionSegmentRows` (`reference-postprocess.js:963-976`) skips CARE rows by `careWeekField` and returns indices whose saved references cell strips to empty.

Chain contents: §66 week-gap bounded replay `topic-citation-planner.js:1098-1300`; §113 relaxed pass nested inside it `:1302-1414` (constants `:66-70`, `grounding_gap` event `:1326-1327`, `relaxedSecondPass` diagnostics `:1409-1412`). Judge is shared: both call sites pass `citationScope:"week"` (`reference-postprocess.js:1117` and `:1769`) → `evaluate-topic-evidence.js:142,171-175`.

### Budget accounting and the starvation mechanism

One `assessmentRun` per HTTP request (`ai.service.js:2117-2123`), allowance `32 calls / 4 min / 2 concurrent / 10 cases per call` (`citation-assessment-run.js:5-8`), shared by every loop, section and phase (`citation-assessment-run.js:10-11`).

Starvation in the sweep phase loop:

```js
// topic-citation-planner.js:1477-1482 — before a discovery cohort is even attempted
if (["block","component"].includes(phase) && callModel && (…exhausted…)) {
  const unsearched = new Set(searches.slice(offset).map(searchKey));
  pendingComponents.filter(item => unsearched.has(searchKey(item))).forEach(item => {
    item.budgetExhausted = true; … item.retrievalStatus.truncated = true; });
  break;
}
```

and at phase entry `:1438-1443` all pending components are marked `budgetExhausted`/`truncated` when the allowance is already spent. Discovery also self-labels truncation when a path returns `>= limitPerPool * 2` rows (`book-lookup/lib/catalog-evidence.js:86`; planner uses `limitPerPool=3` at `:1517-1519`), and that flag becomes `status:"unavailable"`, `reason:"search_truncated"` at `:1723-1729` even for a week whose candidates were staged and judged. Week-gap entry itself is also gated on `!assessmentExhausted()` (`:1130-1131`) and its `maxWeeks` default is **3** (`:1132`), so a 12-row fill cannot be covered in one pass.

### Fill/composition semantics (additivity boundary)

`preserveExistingCitations` is built from the fill facet at `ai.service.js:1845-1847`:

```js
preserveExistingCitations: [...new Set([...(requestStrategy?.fillMissingKeys ?? []),
  ...(requestStrategy?.preserveExplicit && requestStrategy?.fillMissingRequested
    ? [...authorizedOutputKeys].filter(key => !requestStrategy?.regenerateKeys?.includes(key)) : [])])],
```

For the §108 instruction, `sectionFacets` returns `fill` for a populated section with missing cells (`request-strategy.js:382`), so `fillMissingKeys` includes `learning_plan` and `regenerateKeys` does not (`buildFillPlan` `:556-563`). Downstream, `preserveExistingCitations` narrows `writableRowIndices` to saved-empty rows (`reference-postprocess.js:1123-1126`), which is the additivity boundary: existing citation cells are never rewritten on a fill run. Section regeneration (R2, prose without the fill cue) keeps its replacement semantics; `request-strategy.js:807-811` widens fill scope to `!populated || hasMissingContent`, which is the "every week" collapse observed in R1/R6.

---

## 0.2 Baseline gate table — call sites × rescue layers

Legend: **WG** = §66 week-gap K=5 + §102 evidence bundle; **SW** = legacy retained/block/shared/component sweep; **RX** = §113 relaxed second pass. "No" below means the gate provably excludes the layer today.

| User-facing route (call site) | `catalogAssisted` | `noSelectionWeekAdd` / derived rows | WG | SW | RX | Evidence |
|---|---|---|---|---|---|---|
| Assisted full/auto, no `includeKeys` (`generate-chunked.js:950-958` → `reference-postprocess.js:978`) | true when `coordinateSchedule && hasCitationPlan && lookupBook && lookupSubject` | n/a | **Yes** | no (`phases=[]`) | **Yes** | `generate-chunked.js:93,179,217,952`; `planner:948,1430` |
| Non-assisted single-call, named/scoped week add (`reference-postprocess.js:1766-1791`) | false | true (options flag) | **Yes** | yes (trial row) | **Yes** | `reference-postprocess.js:1786`; `planner:1128-1130` |
| §103 segment + EMPTY instruction (`ai.service.js:1856-1857` → `reference-postprocess.js:1093-1097`) | false | true (empty-row derivation) | **Yes** | **Yes** | **Yes** | R3 live: 17/32 calls, relaxed event fired (`legacy-sweep-check/REPORT.md:71,168`) |
| §108 fill-empty card, NON-EMPTY prose + `includeKeys` (`ai.service.js:1839-1858`) | **false** (`includeKeys`) | **false** (non-empty instruction) | **No** | **Yes** (truncated) | **No** | `reference-postprocess.js:1093,1153`; `refill-refs-diagnosis/REPORT.md:132-136` — `citationDiagnostics:(none)`, 9/10 `search_truncated`, 1 cited |
| Section regeneration "regenerate the LP section with references" (`mode:"segment"`, `includeKeys`, no fill cue) | false | false | No | **Yes** | No | R2: 11/11, 7/32 (`legacy-sweep-check/REPORT.md:70,192`) — best demo path, deliberately left on its proven path |
| Selected-book / adjacent-only (Oates) | false (`selectedBooks`) | false (`priorityBookIds.length>0` / `exclusiveBooks`) | No | selected phase | No | R4: 0 complete, 1 without support, 0 mappings (`:72,169`) |
| Pre-generation terminal (no editable LP / conflict / no-change) | n/a | n/a | n/a | n/a | n/a | `reference-postprocess.js:983-998`; `ai.service.js:975-978,1251-1256` |

**Defect shape to close:** row 4. R3 proves the chain already fires from the non-assisted side when the instruction is literally empty; the §108 card's non-empty fill prose is the only scope gate that keeps the same machinery out. No golden contract in `backend/tests` pins the §108 fill route's weak behavior; the §112 criteria string is byte-pinned separately (`ai-topic-evidence-evaluation.test.js`, `concept-tier/REPORT.md §2`) and is out of scope.

## 0.3 Worst-case budget today

§66 = `ceil(K/2) = 3` judge calls/week × `WEEK_GAP_MAX_WEEKS=3` = 9; §113 = 1 batched call/week × 8 = 8; **17 ≤ 32** (adaptiverank REPORT §4). A 12-row fill route reaches none of those 17; its per-phase sweep shares the same 32 calls across all sections, so later rows are marked `truncated` before discovery (§0.1). Scaling rule after the change is recorded in `REPORT.md` with the unified-route math.
