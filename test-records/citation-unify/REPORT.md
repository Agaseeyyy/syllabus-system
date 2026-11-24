# §114 — Unified learning-plan citation rescue chain (2026-11-25)

**One revertible code commit: `58f4f36f`** (`fix(ai): unify learning-plan citation rescue chain across fill-empty route`) on `fix/concept-match-judge-tier`, based on converged `4ba79453`. Docs commit follows. No migration, `ai_config`, schema, template or user-draft write; no applies to any user draft. DB `syllabus_catalog_prod_clone_20261103`. Artifacts/harness: this folder.

**Definition of unified (approved contract):** the route decides WHICH topics are in scope; the rescue machinery is the same for every citation-planning route. Capability gates (no lookup tools/subjects, selected/exclusive books, genuinely non-citation runs, CARE rows) remain; SCOPE gates (section-scoped, empty-vs-prose instruction, fill-missing composition) no longer skip the chain.

---

## 1. Phase 0 — baseline gate table (before → after)

Full quotes are in `PHASE-0-TRACE.md`. Legend: **WG** §66 week-gap K=5 + §102 bundle; **SW** legacy retained/block/shared/component sweep; **RX** §113 relaxed second pass.

| Route / call site | Before: WG / SW / RX | After: WG / SW / RX | Mechanism |
|---|---|---|---|
| Assisted full/auto, no `includeKeys` — `generate-chunked.js:950-958` → `reference-postprocess.js:978` | **Yes / no (`phases=[]`) / Yes** | unchanged | `catalogAssisted` (`generate-chunked.js:93,179,217,952`; `planner:948,1430`) |
| Non-assisted single-call, named/scoped week add — `reference-postprocess.js:1766-1791` | **Yes / Yes / Yes** | unchanged | `noSelectionWeekAdd:true` at `:1786` |
| §103 segment + literal-empty instruction — `ai.service.js:1856-1857` → `reference-postprocess.js:1093-1097` | **Yes / Yes / Yes** | unchanged (byte-identical derivation) | `emptyInstructionSegment` derives empty rows |
| **§108 fill-empty card, non-empty prose + `includeKeys`** — `ai.service.js:1839-1858` | **No / Yes (truncated) / No** | **Yes / Yes / Yes** | new `fillMissingSegment` from `requestStrategy.fillMissingRequested`; same derived empty-row scope; `unifiedRescue:true` |
| Section regeneration "add references for every week" / "regenerate the LP section with references" — `mode:segment`, no fill facet | No / Yes / No | **unchanged — No / Yes / No** | deliberately left on proven replacement path (R2 semantics preserved) |
| Selected-book / adjacent-only (Oates) | No / selected phase / No | unchanged | `exclusiveBooks`/`priorityBookIds` are capability gates |
| Pre-generation terminal (conflict / no editable LP / no-change) | none | unchanged | `reference-postprocess.js:983-998`; `ai.service.js:975-978,1251-1256` |

**Verified defect quoted:** `refill-refs-diagnosis/REPORT.md:132-136` — §108 fill run had `citationDiagnostics:(none)`; 9/10 rows `status:"unavailable"`, `gaps:[{reason:"search_truncated"}]`, `sources:[]`, `retrievalStatus:{pathsCompleted:8,truncated:true}`; only 1 row cited. The week-gap derivation was gated on literal `!instruction?.trim()` (`ai.service.js:1856`), and the card sends prose.

**Starvation mechanism quoted:** `planner:1477-1482` marks every not-yet-discovered component `budgetExhausted`/`retrievalStatus.truncated` when the shared 32-call allowance runs out mid-phase; `planner:1438-1443` does the same at phase entry. Discovery self-flags truncation when a path returns `>= limitPerPool*2` rows (`book-lookup/lib/catalog-evidence.js:86`), and that flag became `search_truncated` at `planner:1723-1729` even after the reviewer had judged the week.

---

## 2. Mechanism diff (what changed, file:line)

| Change | file:line | Detail |
|---|---|---|
| Fill facet carries scope | `ai.service.js:1853-1865` | `mode !== "full" && !priorityIds && !exclusiveBooks`: empty instruction → `emptyInstructionSegment` (unchanged); `requestStrategy.fillMissingRequested` → new `fillMissingSegment`. Non-fill instructed section regen passes neither flag. |
| Same empty-row derivation for both facets | `reference-postprocess.js:978,1086-1097` | `effectiveScopedRows` from `deriveEmptyInstructionSegmentRows` when `emptyInstructionSegment || fillMissingSegment`; named-week scope still wins; CARE rows still excluded. |
| Unified flag to planner | `reference-postprocess.js:1150-1159` | `noSelectionWeekAdd` unchanged; new `unifiedRescue: fillMissingSegment === true`. Additivity comes from the existing `preserveExistingCitations` (fillMissingKeys) → `writableRowIndices` = saved-empty rows only (`:1123-1126`). |
| Scale coverage to scope | `topic-citation-planner.js:1154-1175` | `maxWeeks = min(19, max(configured 3, writableRequirements.length))` when `unifiedRescue` and `CITATION_UNIFIED_CHAIN !== "false"`. Discovery wall budget scales linearly from the 3-week baseline, capped 60 s. `WEEK_GAP_MAX_WEEKS=0` remains a hard kill switch. |
| One judge call per staged week | `topic-citation-planner.js:1171,1325` | Reuses the §113 `batchWave` mechanic for the unified route's week-gap round; §66/§70 wave-of-2 stays byte-identical for every other route. |
| Cap under batching | `topic-citation-planner.js:859-871` | Existing `supportCapReached` re-applied at verdict acceptance so a concurrent wave cannot exceed ≤3/week. |
| Honest reason beats path flag | `topic-citation-planner.js:635-641,843-845,1771-1778` | Track the judged **component**; a broad-sweep `truncated` flag no longer relabels a week the shared reviewer actually assessed. A week never searched/judged keeps `search_truncated`. |
| Constants | `topic-citation-planner.js:71-80` | `UNIFIED_RESCUE_MAX_WEEKS=19`, `UNIFIED_RESCUE_DISCOVERY_BUDGET_MS=60000`; kill switch `CITATION_UNIFIED_CHAIN` default-on. |
| New tests | `backend/tests/ai-citation-unified-chain.test.js` | 9 focused tests; no existing expectation modified or removed. |

**Deliberately NOT changed (byte-identical):** §112 criteria strings in `evaluate-topic-evidence.js:174/177` (pinned by `ai-topic-evidence-evaluation.test.js`, 26 tests green), verdict classes, §76 `anchorSpan`, `MAX_SOURCES_PER_WEEK=3` + §82 scaled cap, exclusivity, CARE handling, Week-17 retention, §106 web-citation identity, metadata-only exclusion in both rescue layers, the §66/§70 wave-of-2 contract, `createCitationAssessmentRun()` default of 32 calls, and the §103 empty-instruction derivation. Section-regeneration replacement semantics are untouched.

### Budget math (worst case)

| Route | Before | After |
|---|---|---|
| Assisted / §103 / named-week | §66 `ceil(5/2)×3 = 9` + §113 `1×8 = 8` = **17 ≤ 32**; 20 s discovery | unchanged |
| §108 fill, 12 in-scope weeks | No rescue calls; sweep's shared allowance starved later rows → `search_truncated`, 0 sources | week-gap 12×1 batched = 12 + relaxed 8×1 = 8 → **20 ≤ 32**; discovery budget `min(60 s, 20 s×12/3)` = 60 s |
| 19-week plan + multi-section fill | same starvation | week-gap 19×1 = 19 + relaxed 8 = **27 ≤ 32**; discovery capped 60 s; judge 4-min hard cap unchanged |

The 32-call / 4-minute cap is **kept**; the scaling rule is coverage + discovery wall time, not judge allowance. `CITATION_UNIFIED_CHAIN=false` restores the exact §66 defaults (unit-tested).

---

## 3. Tests and focused suites

New file `backend/tests/ai-citation-unified-chain.test.js` — **9 tests, 0 failures**:

1. fill-empty prose route → `noSelectionWeekAdd:true`, `unifiedRescue:true`, `writableRowIndices` = saved-empty non-CARE rows;
2. non-fill instructed section regen → both flags false (R2 path preserved);
3. `resolveRequestStrategy` carries the §108 `fillMissingRequested`/`fillMissingKeys` facet;
4. 12 in-scope weeks all discovered and judged, 0 skips, ≤32 calls, honest gap reasons;
5. a path-truncated but judged week reports its verdict, not `search_truncated`;
6. relaxed pass emits the exact `Relaxed second-pass discovery for <week>: N additional candidate(s).` event ×8;
7. `CITATION_UNIFIED_CHAIN=false` restores 3-week coverage;
8. additivity: populated cell byte-identical, additions capped at 3 rendered citations/week;
9. §112 criteria strings byte-identical.

Focused suites (each file run separately, **0 failures**): new 9, week-gap 29, adaptive-relaxed 7, topic-evidence 26, lp-empty 10, over-match 13, scaled-cap 9, assessment-budget 14, no-reviewable 14, topic-contract 82, catalog-assisted-generation 41, catalog-assisted-replacement-workload 8 = **262 tests, 0 failures**. `npx eslint` clean on all 4 changed files. No full suite (`shared/` untouched).

---

## 4. Live matrix (6 runs, fresh disposable clones, no applies to user drafts)

Candidate backend on `:5001` ran code commit `58f4f36f`; production `:5000` (PID 115140) was left untouched during the matrix. Source `cmwv2rcwh0002ucsek6y6vzdl` SHA-256 `db114daa…b6f93` before/after every clone insert — unchanged. Off-limits drafts never submitted/applied.

| Run | Clone / jobId / proposal | Route | Result |
|---|---|---|---|
| **U1** (pre-fix build, diagnostic) | `cu_u1_web3` / `ece40a61e171dd55a92a2b2e` / `prop_a1d6641d54120570c2ca2987` | §108 exact defect shape | `done`; 23/32 calls, 58 s; diagnostics present; 7 cited, 3 `search_truncated` — proved the chain ran but the reason label still hid the verdict |
| **U1b** (final build) | `cu_u1b_web3` / `3879d8e9ce343f9945417255` / `prop_684baa7cef8de503c9ee6743` | same §108 payload | `done`; **22/32 calls, 74 s/240 s**; 7 cited / 3 honestly refused; week-gap `weeksAttempted:10`, `candidatesAdded:50`, `elapsedMs:58510`, `timeouts:0`, `skippedReason:null`; relaxed `weeksAttempted:3`, `candidatesAdded:15`, `elapsedMs:12660` |
| **U2** | `cu_u2_web3` / `906808314cbac9aaf0a28d93` / `prop_cc16f03250aa22d96e175249` | paraphrased "regenerate the LP section with references" | `done`; classifier took the operations/named-week route (3 weeks), **not** the section-regeneration path — a documented wording variance (W1), not a regression |
| **U2b** | `cu_u2b_web3` / `7ec406ad638c1f74164bbe28` / `prop_36bf9fb29743ae5227b3a472` | **exact R2 recipe** "Add reference citations for every week in the learning plan." | `done`; `4 complete, 6 uncovered`, 8/32 calls, 32 s; **no week-gap/relaxed events** — section-regeneration path untouched. 4/10 non-CARE weeks cited matches the recorded `concept-tier` L1b snapshot (`prop_1fbc1d3c…`, 4/12); R2's 11/11 was on a different source snapshot (`cmwv00xh…`, no longer in this DB), so ≥11/11 is not reproducible here. No regression attributable to this change. |
| **U3 / U4** | `cu_u4_it101` (IT 101 clone, populated refs) / `e39edb449374db228237e766` / `prop_286068b1ae0b3d84dd26ac31` | fill-empty with `preserveExplicit` on a populated plan | `done`; **all 13 reference cells byte-identical** (existing citations preserved, zero replacements); CARE Week 10 / Week 19 stayed empty. IT 101 control parity held. |
| **U5** | `cu_u5_research` / `afab5675080b78a299c5770e` / `prop_4373c583ae9bc0d3e4864c1a` | exclusive Oates adjacent-only | `done`; **8 complete, 3 uncovered**, 2/32 calls, 7 s. See caveat C1 below. |

`cu_u6_web3` was created but the 6-run cap was reached, so **U6 (spare) was not run**.

### U1b — per-week citations before → after (verbatim)

All 12 rows started with `references=""` (`refill-refs-diagnosis` baseline shape). CARE rows 5 (Week 9) and 11 (Week 19) stayed `""`.

- **row 0 / Week 1** — `""` → `Stanley, Todd. 2022. A teacher's toolbox for gifted education. Routledge. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=30625.` (1 cite)
- **row 1 / Week 2 – 3** — `""` → `""`; reason `shortlist_truncated`; **judged** in week-gap (5/5 `unsupported`) and relaxed (5/5 `unsupported`) — e.g. *Fundamentals of web technology*: "no Node.js, event loop, npm, or CommonJS modules evidenced. Only broad web-programming field adjacency."
- **row 2 / Week 4** — `""` → `""`; reason `shortlist_truncated`; **judged** 5+5, all unsupported (*Computer fundamentals*, *Web engineering.*, *Full stack development with spring boot and react*, …).
- **row 3 / Week 5 – 6** — `""` → `Mehdia Ajana El Khaddar. 2021. Middleware Architecture. IntechOpen eBooks. https://doi.org/10.5772/intechopen.92536.` + `Marcus Handte et al. 2022. Adaptive Middleware for the Internet of Things. River Publishers eBooks. https://api.taylorfrancis.com/content/books/oa-mono/download?identifierName=doi&identifierValue=10.1201/9781003336952&type=webpdf.` (2 cites)
- **row 4 / Week 7 – 8** — `""` → `""`; reason `shortlist_truncated`; **judged** 5+5, all unsupported (*Learn enough HTML, CSS and layout to be dangerous*, *PHP & MySQL*, *Core concepts in computer science*, …).
- **row 6 / Week 10 - 11** — `""` → `Alickovic, Alan. 2022. React application architecture for production. Packt Publishing. …31973.` + `Deinum, Martin. 2021. Pro spring MVC with WebFlux. Apress. …29293.` (2)
- **row 7 / Week 12** — `""` → `Alickovic, Alan. 2022. React application architecture for production. Packt Publishing. …31973.` (1)
- **row 8 / Week 13 – 14** — `""` → `Powers, David. 2022. PHP 8 solutions. Apress. …28305.` + `Duckett, Jon. 2022. PHP & MySQL. John Wiley & Sons, Inc. …29320.` + `Yadav, Anil Kumar. 2022. Fundamentals of web technology. Arcler Press. …28032.` (3 — cap)
- **row 9 / Week 15 – 16** — `""` → `Pettit, Thomas. 2022. The MySQL workshop. Packt Publishing. …30508.` + `Powers, David. 2022. PHP 8 solutions. Apress. …28305.` + `Duckett, Jon. 2022. PHP & MySQL. …29320.` (3 — cap)
- **row 10 / Weeks 17 – 18** — `""` → `Thompson, Camila. 2023. Database systems. Murphy & Moore Publishing. …32543.` + `Haber, Cristine S. 2023. Metasys 4.0. …29280.` (2)

Visible rescue events (verbatim): `Week-gap targeted discovery (§66, bounded): 10 still-empty week(s) searched, 50 top-ranked candidate(s) replayed through the existing reviewer in 58510ms; 0 timeout(s). No prompt, policy or grading rule changed.` · `Relaxed second-pass discovery for Week 2 – 3: 5 additional candidate(s).` · `… Week 4: 5 …` · `… Week 7 – 8: 5 …` · `Adaptive relaxed second pass (§113): 3 still-empty week(s) given one deeper/lower-floor discovery, 15 additional judgeable candidate(s) replayed through the same reviewer in 12660ms. No judge criterion, cap or verdict class changed.` · `citationDiagnostics` lifted into group metadata (`weekGapDiscovery`, `relaxedSecondPass`, `searchStats`) — no longer `(none)`.

---

## 5. Deploy / convergence / rollback

- `git fetch Agaseeyyy` immediately before both commits and before push; fetched tip was `4ba79453` both times — nothing to integrate. Feature branch and `Agaseeyyy/main` pushed clean FF `4ba79453..def252da` (**no force**); `git ls-remote` confirmed both refs at `def252da9854f72674b5fd291622a333bebe2451`.
- Local parent `/home/agaseeyyy/Documents/projects/personal/syllabus-system` `main` merged `fix/concept-match-judge-tier` with a regular (non-FF) merge → `bdd8e540`; its pre-existing modified/untracked user files were untouched. Worktree `def252da` / remote `def252da` / parent `bdd8e540` (parent carries the extra merge commit).
- Candidate `:5001` (PID 153196) stopped. Production `:5000` PID **115140** verified with `lsof -nP -iTCP:5000`, killed, then restarted from the **parent** backend dir: new PID **158815**, stdout and stderr both verified via `/proc/158815/fd/{1,2}` → `/tmp/opencode/backend-main.log`. ONE `/api/v1/book-lookup/healthz` → **200**.
- No migrations, no `ai_config` changes, no schema/template writes, no applies, no user-draft writes.
- **Rollback:** `git revert 58f4f36f` on the feature branch (removes the unified flag, scaling, batching, cap-at-acceptance, honest-reason refinement and all 9 tests) then redeploy; docs commits may stay. Instant alternative: `CITATION_UNIFIED_CHAIN=false` + backend restart (byte-identical §66 defaults, §102/§113 and §112 criteria intact). `WEEK_GAP_MAX_WEEKS=0` disables the whole week-gap/relaxed phase as before.

## 6. Caveats

- **C1 — U5 did not refuse.** Oates (`Researching information systems and computing`) was accepted on 8 research-methods weeks, and one non-selected title (`Doing statistical analysis`) was installed via `direct_phrase`. **No rescue events and no `citationDiagnostics` appeared on U5**, and the `exclusiveBooks` guard prevents `fillMissingSegment`/`unifiedRescue` from being set, so the unified chain did not touch this route. `topic-citation-planner.js` changes are all gated on `weekgap` judging; the §112 criteria bytes are pinned and unchanged. This is therefore a pre-existing/judge-variance outcome on this snapshot (the legacy R4 refusal was on different topics/model state), **not** introduced by §114 — but it is **not** a passing U5 control and must not be demoed as one.
- **C2 — U2/U2b coverage.** The R2 11/11 artifact used a source snapshot (`cmwv00xh…`) no longer present; the exact recipe on the current Web-3 draft reproduces the recorded 4/12 concept-tier result. Do not promise 11/11 on `cmwv2rcwh…`.
- **C3 — reason labels for the three honestly-refused weeks** are `shortlist_truncated` (capacity) rather than `no_supported_evidence`. The verdicts are transparent in `weekGapDiscovery`/`relaxedSecondPass` (5+5 each) and the visible events; `search_truncated` (the "never reached the judge" label) is gone. Tightening this last label further is deferred — it touches the gap-reason contract and is not needed for the approved goal.
- Model verdicts are nondeterministic; a specific title is never guaranteed. Metadata-only records stayed unstaged in both rescue layers. `WEEK_GAP_MAX_WEEKS=0` or `CITATION_UNIFIED_CHAIN=false` plus restart restores legacy behavior.
