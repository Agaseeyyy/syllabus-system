# Instructor source selection remediation handoff

Date: 2026-11-13  
Branch: `feature/user-book-selection`  
Worktree: `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`  
Application HEAD when written: `5c4f66da`  
Status: **implementation in progress; not ready to merge or claim complete**.

This file concerns instructor-selected **book sources** for syllabus generation; its name follows the requested handoff filename. The user asked to continue implementing the remediation and **commit each completed unit**. All application changes described below were committed in separate checkpoints. Do not interpret a commit or a passing narrow test as proof that all routes satisfy the feature contract.

## 1. Read these first

1. Full remediation plan: `/home/agaseeyyy/.opencode/plan/instructor-source-selection-remediation.md` (external to repository).
2. Original architecture: `/home/agaseeyyy/.opencode/plan/topic-level-citations-architecture.md`.
3. Shipped week-scope architecture and fixes: `/home/agaseeyyy/Documents/projects/personal/syllabus-system/handoff-zcode.md`.
4. Feature history and original decisions: `INSTRUCTOR-SOURCE-SELECTION.md` (its environment/status figures are stale).
5. Browser matrix and historical findings: `BOOK-SELECTION-TEST-PLAN.md`, `BOOK-SELECTION-TEST-REPORT.md`, `MANUAL-TEST-PROMPTS.md`.
6. Inspect current `git status`, log, and relevant `AGENTS.md` files before editing. The working tree was clean before this handoff file was created.

The existing generation, citation, evidence, proposal, and apply pipeline is the required architecture. Do not add a second book-selection pipeline.

## 2. User decisions and preserved invariants

- A selected book is a **generation input and priority candidate**, not an approved citation or manual Section VI edit. Other eligible books are allowed by default; only the explicit checkbox requests exclusivity.
- Strict evidence review is mandatory: no unsupported citations, no fabricated evidence, no forced citation. Both semantic checks and verbatim **quote** containment remain; a quote need not contain the entire week phrasing. Substantive partial week coverage can qualify.
- Preserve citation `contractVersion: 5`, week-scope assessment, `MAX_SOURCES_PER_WEEK = 3`, the 30-total/10-supplementary week-scope capacity, the separate additional-reference-view quotas, `subjectiveCoverage` normalization and bounded re-quote.
- Preserve bare `CARE WEEK` formatting, contact hours, task numbering, narrow authorization, frozen decisions, request-wide assessment budget, evidence-store partitions, proposal contracts and atomic apply.
- Generated canonical citations are `Authors. Year. Title. Publisher. URL.` An explicitly authorized formatting edit is a separate identity-preserving operation.
- UI retains one **Add source** action, compact presentation, tooltip explanations, Back to Assist/Clear/icon-only Remove controls. Sources and exclusivity persist per syllabus in `sessionStorage`, not as draft database preferences.
- Keep `backend/src/modules/ai/references/evaluate-topic-evidence.js`, `backend/src/modules/ai/references/citation-selection.js`, and `backend/src/modules/ai/llm/prompts.js` unchanged unless a separately demonstrated defect and explicit approval justify a change. They have not been changed in this remediation.
- Course descriptions are instructor setup. Legacy drafts and unrelated template/column-mapping failures are separate issues. Do not weaken production validation to make a fixture pass.
- Do not reset/revert unrelated work, run ingestion, accept proposals, or save/edit user drafts during investigation. Do not automatically rebase, merge, or push.

## 3. Correct diagnosis and original observations

The original report's causal claims were reviewed against code and raw artifacts:

- **Not proven:** Auto scope loses an approved selected-book support. B1 reached priority assessment and had zero supports; C3 had one on a different generated schedule.
- **Not proven:** a weaker book beat a stronger book. The former priority round assessed only one ranked selected candidate per week per source pool, so the other candidate might never have received an equivalent judgment.
- **Not proven:** D1/D2 show exclusivity has no effect. They generated different schedules; annotation transport was `absent` versus `malformed`.
- Confirmed C2 returned HTML instead of JSON; C4 contained trailing content after a JSON object. The chunked path already had JSON feedback/retry; single-call did not.
- D4 actually ran chunked generation and completed outcomes before `SDG selections must contain official catalog IDs.` The precise generated value/caller was not captured. Do not assert an exact retrospective cause.
- Matrix: **18 cases total: A2 selection-only plus 17 generation cases**. The latter had 14 completed and three failed terminal outcomes, not a semantic pass/fail score. B7 events show **0 complete, 11 unsupported, 0 cited**; its report previously copied B6's eight cited rows and 1,577-character Section VI. Verify its durable proposal before claiming its Section VI contents.
- B2 cited the word-processing book, C3 cited the spreadsheet book, and D1 cited a selected networking book. Default-mode fallback to an unselected eligible record is permitted.
- Preserving pre-existing references/Tools or formatting prompts requires separately approved populated baselines; the historical empty-draft runs do not prove preservation.

Raw historical artifacts: `/tmp/opencode/booksel2/`; backend log: `/tmp/opencode/wt-be-exclusive.log`. They do not reliably contain all submitted payloads, raw responses, exact decisions, or proposal IDs. Prior poll failures did not kill in-memory jobs; several original D1/D2/D3 attempts persisted proposals.

## 4. Remediation commits already made

The initial feature branch had 29 commits beyond its merge base with `main`. The following **22 remediation commits**, oldest first, were added after feature HEAD `592c4c05`:

| Commit | Implemented checkpoint | Important limitation |
| --- | --- | --- |
| `13821f65` | Planner candidate waves, empty exclusive planner set, single-call JSON retry, tests and cache version bump. | Route-level parity and UI were not complete. |
| `96a03e41` | Correct historical report counts and causal claims. | Historical source/test-plan text can still contain stale assumptions. |
| `b6a7dcda` | Make server-selected catalog records available to section reference grounding without altering the actual lookup collector. | Verify preservation and identity ambiguity in integration cases. |
| `7909bb20` | Quality check uses mapped week field instead of a week in any cell. | Does not yet validate full contiguous schedule before retry. |
| `98762269` | Repair row-quality retry fixture by disabling coordinated scheduling for that non-coordinated fixture. | Not a replacement for full schedule integration tests. |
| `1a995f0a` | Reuse year reconciliation for already-extracted operation citation policy. | Check policy reuse in all finalizers and older operation paths. |
| `f326d732` | Thread selected books to operation engine and filter its lookup results in exclusive mode. | Initially insertion-only; replacement and legacy paths still need review. |
| `d6b6a933` | Reject unselected newly introduced scoped weekly citations in exclusive mode. | Existing citations and formatting must remain identity-preserving. |
| `46e0bf47` | Fail closed on unselected new reference-only entries in section postprocessing; restrict repair pool. | Check pre/post normalization, existing references, Tools, RefId selections, web, and true record identity. |
| `96ea18cf` | Report missing/over-limit selected IDs and clarify exclusive mode with no IDs when `includesReferences`. | `includesReferences` is not necessarily precise authorized scope; test non-citation/format-only requests. |
| `4d9079fe` | Display `citation_selection` events with generation evidence details. | Events are not durable complete per-book diagnostics. |
| `8a699025` | Avoid claiming all candidates were assessed in progress event. | Candidate count can still include unavailable/budget cases; inspect semantics. |
| `4f064128` | Harness uses `syllabusAiUpdate`, writes unique attempt files, stops arbitrary first-result fallback. | Harness is still unfinished; see section 7. |
| `e1af618f` | Supply selected server records to authorized insertion generation, no lookup required. | Selected records must still satisfy requested topic; evaluate actual enforcement, not prompt alone. |
| `ea9c5df5` | Fix regression from initial JSON retry change by permitting an injected `generateAttempt`; service passes its `generateOnce`. | Add real production-wiring malformed-JSON regression, including retries/queue/budget behavior. |
| `6ad0d7cf` | Add B1–B7, C1–C5, D1–D4, E1/A2 specs, exact `data-book-id`, request capture. | No live verification after edits; scope selectors, request interception, IDs, payload privacy, and polling need verification. |
| `428060b1` | SDG errors identify section/row/field without exposing topic text. | Exact D4 cause remains unknown. |
| `342b6b26` | Capture priority assessment verdicts in request-owned assessment run and include optional summary in fresh-proposal group metadata. | **Partial:** no full unassessed/cap/no-evidence reasons, final citation/view membership, operation parity, or complete recovery semantics. |
| `abe41efe` | Render optional summary on loop section review. | Not complete for reference-only scalar sections, all proposal engines, and final-use accounting. |
| `f1a17036` | Mark policy-excluded selected records in the initial summary. | One coarse reason; no source/year/ID distinction. |
| `ce323b80` | Move chunk SDG validation into existing bounded quality retry. | Needs focused real-orchestrator success/exhaustion/annotation-ownership tests. |
| `5c4f66da` | Move single-call SDG validation into existing bounded quality retry. | Needs focused real-orchestrator tests and careful confirmation that candidate merge/locks remain safe. |

No production database migration, generation run, browser retest, proposal acceptance, or draft edit occurred during this remediation implementation.

### Session 2 commits (after the initial handoff)

| Commit | Implemented checkpoint | Tested with |
| --- | --- | --- |
| `6528ce58` | Record the pinned-baseline full-suite comparison (see section 6). | Baseline vs HEAD full `npm test`. |
| `a7956be4` | New pure `references/selection-outcomes.js`: derive each selected book's FINAL validated uses (weekly credited, reference-list, suitable reading) and a derived `finalStatus` from the v5 `referenceMapping` + grounded list evidence; enrich the proposal `selectionSummary`; render outcome + uses in `section-ai-diff.tsx`. | `ai-selection-outcomes.test.js` (11), `ai-topic-citation-contract.test.js` wiring, `ai-schedule-review.test.tsx`, tsc. |
| `864854a4` | Share `buildSelectionSnapshot`; attach the enriched outcome summary to **authorized-operation** proposals (`runAuthorizedUpdatePath`), and treat operation `referenceEvidence` as reference-list appearances. | `ai-update-generation-pipeline.test.js` (inert-selection wiring), `ai-selection-outcomes.test.js`. |
| `d544497a` | Production-wiring SDG recovery regressions for the chunked path; export `generateSingleCallWithQualityRetry` as a test seam and add single-call SDG regressions. | `ai-sdg-retry.test.js` (2), `ai-single-call-sdg-retry.test.js` (2). |
| `b8f59434` | Regression pinning the single-call JSON retry seam (injected `generateAttempt`, invalid-JSON feedback recovery, permanent-error no-retry). | `ai-chunk-retry-seam.test.js` (3). |
| `af65adb7` | **Applicability from actual authorized scope** (`selectionScopeApplicable`): selection is inert on formatting-only (`reformat`) and outline/policies-only edits; `priorityBooks` resolution, seeding, prompt injection, exclusive passes and the selection snapshot are gated on it; out-of-scope books report `out_of_scope`. | `ai-selection-outcomes.test.js`, `ai-update-generation-pipeline.test.js`, frontend + tsc. |
| `311637ea` | Exclusive mode now also rejects an unselected book introduced by a **whole-bibliography/ reference-section replacement** in `finalizeScopedCitationGroups` (not only weekly cells). | `ai-topic-citation-contract.test.js` new guard test, 76/76 suite. |
| `e2736f85` | Render reviewed-but-refused `suitableReadings` in the coverage matrix as "Suggested readings" (separate from credited coverage). | `section-ai-diff-suitable-readings.test.tsx`, tsc. |
| `50f4f44c` | Surface the selection outcome on scalar reference sections (Section VI); the scalar diff previously returned before the summary block. | scalar-section test, full frontend (2 pre-existing failures). |
| `9f59ea80` | Harness: resolve plan/week/reference keys from template roles (flag `unmapped`), broaden payload capture, configurable API base, fix summary fields. | `node --check`, ESLint. |
| `d93debae` | Keep existing unselected weekly citations and inert selection out of the exclusive guard (`effectiveExclusiveBooks`; prior-book identity resolution). | `ai-topic-citation-contract.test.js`, 130/130 focused. |
| `d6f5f00d` | Retry a non-contiguous whole generated schedule (`findScheduleContiguityDefects` → chunk retry) before the strict `buildScheduledBlocks`; scoped edits exempt; CARE advances the run. | `ai-row-quality.test.js` (unit + orchestrator wiring), schedule suites. |
| `641837e5`, `d2f10b19` | Handoff gate notes; escaped a UI apostrophe. | lint, tsc. |

All focused suites listed pass; the only failures observed are the pre-existing ones in section 6 (confirmed at the pinned baseline). The exclusive reference-section guard and applicability gating were added after the second full-suite run, so run the full backend/frontend suites again before integration.

### Session 3: independent review of session 2 (2026-11-14)

A separate review re-verified the remediation against the plan and the pinned baseline, then fixed the defects it found. Verification evidence: full backend suite at session-2 HEAD reproduced the claimed `1510 tests / 1466 passed / 37 failed / 7 skipped` exactly, including the `DOCBUILDER_PATH` artifact (this worktree's `backend/.env` points at the same `/opt/onlyoffice/documentbuilder-9.4` binary, so that failure is expected here); frontend solo run `206 passed / 2 failed` deterministic (`generation-job-clarification`, `topic-sdgs`, both pre-existing), with extra parallel-run failures proven to be worker flakiness (13/13 in isolation). Protected files remain at zero diff.

| Commit | Fix | Tested with |
| --- | --- | --- |
| `27bf2db9` | `postProcessSectionReferences` now receives `exclusiveBooks` gated by `selectionScopeApplicable` like every other consumer; an out-of-scope or formatting-only edit can no longer drop the lookup texts and trip the catalog-outage backstop against untouched reference content. | focused selection/reference suites 35/35, pipeline 23/25 (2 known pre-existing), contract 77/77, priority+row-quality 32/32, scoped ESLint. |
| `4ab0175b` | `collectBookUses` reads the planner's `sourceId` spelling for `suitableReadings` (with `bookId` fallback); the `suitable_reading` final status was previously unreachable and refused-but-suitable books showed as `refused`. | new regression in `ai-selection-outcomes.test.js`. |
| `1e00aa49` | `persistFreshGenerationProposal` attaches the selection snapshot to citation-capable groups even when their citation sections end empty (all refusals, exclusive-empty cleared lists), so the durable outcome survives recovery instead of living only in transient events. | no new orchestration test (prisma-bound `withDb` helper is suite-local); existing wiring test unchanged; verify in the browser retest. |

Known gaps that remain open after the review (do not rediscover them as new): the legacy `operationVersion !== 3` path still lacks a reconciled `citationRequest` at finalize (the two pre-existing pipeline failures); both seed sites report missing-`publishYear` books as "published before the floor"; `findScheduleContiguityDefects` over-reports rows after the first defect (`previousEnd = null` cascade — noisy feedback, not unsafe); the exclusive reference-section guard string-diffs additions, so an identity-preserving restyle of an existing unselected citation raises a 422 on populated baselines (the weekly-cell guard resolves prior identities; the reference-section guard does not).

### Session 4: live retest rounds 1–2 (2026-11-14)

Two Playwright rounds against the live UI (app model `deepseek wb/deepseek-v4.1-flash-sg` via localhost:20128; DB `syllabus_catalog_prod_clone_20261103`; nothing accepted except one user-authorized baseline acceptance in round 2). Raw evidence: `/tmp/opencode/retest-s3/` (round 1) and `/tmp/opencode/retest-r2/` (round 2).

**Round 1 — empty-draft matrix (A2, B1–B7, C1–C5, D1–D4, E1): 17 PASS / C2 PARTIAL.** The remediation's target claims are all fixed and live-verified: selected-book drops are recorded honestly (suitable readings + durable `selectionSummary`); C2/C4 invalid-JSON and the D4 SDG failure no longer reproduce; exclusivity holds end-to-end (D1 fail-closed scan clean, D2 control cites unselected books when OFF); the 2026 book is cited under the year floor with the floor honored (B7).

**Round 2 — accepted populated baseline (IT 1211, `prop_7adb2eadaf2ba318e0948bbc` accepted cleanly — first citation-bearing apply, zero validation errors) plus explicit placement operations.** P2/P5/P6 PASS (named-book placement is precise; exclusivity/subject invariants held). Five defects, in fix-priority order:

1. **CRITICAL — formatting request + exclusive selection silently regenerates with unselected sources (C1r, `prop_5b3d9970…`).** "Use APA format… keep the same sources" was classified formatting/out-of-scope, so `selectionScopeApplicable` disarmed every exclusive guard, while the engine still executed a citation-bearing REGENERATE: 4 new unselected weekly citations, the selected Almaweri dropped, Section VI wholesale-replaced by 6 unselected books. The applicability gate must key on what the engine actually does, and requested exclusivity must survive as an output constraint whenever citation planning runs.
2. **HIGH — app-generated citation fails the app's own verifier on re-edit.** Catalog record `cmw8g5k4k00ldjmsei635i83u` stores publisher `"Willford Press,"` (trailing comma); the accepted baseline cites "Byrne… Willford Press,."; any later edit to that Weeks 2–3 cell re-validates the line as unverified and the repair loop exhausts (fail-closed 422). P1/P4 were blocked by this. Render/verify must agree on trailing punctuation.
3. **HIGH — pending-proposal review is not durable across reload.** `pendingByKey` is memory-only and the sessionStorage job key is removed when polling exits; a PROPOSED proposal (C1r) has no review banner or accept/reject path in the UI after reload. Round 1's "recovery confirmed" was the stuck-composer in-flight-key path, not durable recovery.
4. **MEDIUM — operations engine does not resolve "the selected books" from the `selectedBookIds` payload** (P3 clarified with "which books?"); naming titles in the prompt works (P2/P3b).
5. **MEDIUM — stuck composer after a transient job-poll 500** (recurs; reload recovers; jobs/proposals unaffected).

Environment lesson: the round-1 backend had been serving **stale pre-remediation code from Node's module cache** while presenting as the worktree server; verify freshness (HEAD-only event wording, process start time) before any live run, and prefer a restart convention or `--watch`.

### Session 5: defect fixes from the live rounds (2026-11-14, user-approved)

| Commit | Fix | Tested with |
| --- | --- | --- |
| `8a187660` | **Defect 2 (critical):** requested exclusivity is now an output constraint at every final boundary regardless of scope classification — requested books resolve even when the scope is not citation-bearing; the single-call intent boundary runs `finalizeScopedCitationGroups` + attaches the selection summary (the route C1r fell through had neither); the authorized-update guard stays armed. The reference-section guard resolves restyled lines back to prior records, which also closes the known populated-baseline restyle-422 gap. Injection stays gated by `selectionScopeApplicable`. | new contract regression (restyle passes, new unselected rejected), contract 78/78, pipeline 23/25 (2 known pre-existing), section-scope/op-refs/ref-count 23/23. |
| `e8ad3921` | **Defect 1 (high):** kept pre-existing citations no longer fail their own verification — unresolved operation lines resolve through the catalog's canonical identity resolver (server record = verified; invented citation still resolves to nothing; resolver outage fails closed). Both canonical renderers strip catalog-field trailing separators, ending the `"Willford Press,."` malformed line. | new operation-references regression (kept line resolves), new composer regression, op-refs + catalog-format 15/15, citation suites 123/123. |
| `de0bf5d` | **Defect 4 (high):** pending-proposal review survives a reload — new `GET /syllabus/:id/ai-updates/pending` (latest five, role-guarded, `fromRecord` shape) + server action; the editor hook replays the poll-success hydration when no in-flight job exists; resume read uses `window.sessionStorage`. | new coordination regression (hydration from server proposal), coordination 16/16, tsc, eslint. |
| `4e499b7d` | **Defect 3 (medium):** operation planning now receives the selected-book identities, so "add the selected books to Weeks 4-5" resolves from the request payload instead of clarifying for titles; policy eligibility still applies after the request resolves. | new operation-references regression (planning prompt carries the records), op-refs 10/10. |

Remaining after these fixes: defect 5 (stuck composer after a transient poll 500) is unfixed; the C2r missing-year wording probe and the P4 weak-book honesty refusal were never exercised live (blocked pre-fix by defects 1/2's predecessors); the round-1 C2 PARTIAL (references-only scope leaves the selected book unexplained in the summary) is open. A retest of the placement scenarios (P1, P4, P3, C1r, C2r) on a fresh populated baseline is the natural next verification.

### Session 6: round-3 live retest (2026-11-14, user-approved acceptance)

Evidence: `/tmp/opencode/retest-r3/`. Fresh baseline accepted cleanly (`prop_acd7e2a67db5cebcdf30c9ec`, 5 groups, no validation errors; all newly rendered lines free of ",." — the sole survivor is the pre-existing Byrne line carried forward verbatim in Section VI, legacy text not re-rendered).

| Fix under test | Live verdict |
| --- | --- |
| `8a187660` exclusivity at every boundary | **CLOSED** — C1r fail-closed 422 with the exact guard wording instead of silent wholesale replacement; prior lines resolved via record resolution |
| `de0bf5d` pending-proposal recovery | **CLOSED** — review banner + accept path returned after reload via the pending endpoint; limitation: the UI hydrates only `proposals[0]`, older pending proposals are API-reachable but banner-invisible |
| `4e499b7d` planning sees selected identities | **CLOSED** — "Add the selected books to Weeks 4-5" produced `operation_ready 2 operation(s) validated`, no clarification; honest fail-closed under exclusivity (0/5 supported) |
| `e8ad3921` kept-line verification | **ONE CHECK SHORT** — kept lines now verify, but the duplicates guard then flagged them ("These sources are already present"), so P1/P4 still failed → fixed in `9186e6b2` |

**`9186e6b2`** (post-round-3): a rewrite that keeps a line the draft already cites is exempt from the already-present duplicate signals (in-batch duplicates still rejected). Regression extends the kept-line test to the live P1 shape (kept line already in the section) plus the in-batch counter-case; op-refs 10/10, adjacent suites 93/93, scoped ESLint.

Unchanged after round 3: C2r wording probe still unobservable (the compound prompt triggers an honest rebuild-vs-add clarification before any year filter runs — needs a differently phrased request); defect 5 (stuck composer) recurred once, recovered by reload; minor: composer retains the previous prompt after a failed run, Books-tab search clears card check-state. Next verification: P1/P4 rerun on the existing populated baseline (no new acceptance needed — but the backend must be restarted onto ≥ `9186e6b2` first).

### Session 7: round-3b confirmation (2026-11-14)

Evidence: `/tmp/opencode/retest-r3b/`. Draft byte-identical all round; nothing accepted.

- **`9186e6b2` duplicate symptom CLOSED live** — the round-3 "already present" rejection did not recur in either P1r or P4r; both runs passed the fixed guard (`operation_ready` emits after it).
- **Wording defect CONFIRMED and fixed** — C2rb (rephrased prompt) captured verbatim: `1 instructor-selected book(s) were not used: 1 published before 2019` for a `publishYear = NULL` book. `fc4a02ce` reports missing-year books as "without a publication year in the catalog" at both seed sites; structured `selectionSummary` was already accurate (`policy_excluded`).
- **New downstream blocker found and fixed** — P1r/P4r died one gate later at the weekly source-exactness check (`reference-postprocess.js` "Select distinct, exactly identified catalog or verified non-book sources…"): emitted lines resolved only against the candidate registry, so a kept line restyled beyond the registry's matcher failed exactness. `fc4a02ce` lets an unresolved emitted line inherit the identity of a prior cell record it still canonical-matches (lazy prior-line resolution shared with the exclusivity branch — the exclusivity path no longer resolves twice), and the exactness failure now LOGS the emitted + prior cell lines so any further occurrence is diagnosable offline. For P4r the gate also documented a real rule (the model proposed a weekly citation without listing it in Section VI).
- Focused suites 133/133 + 84/84 after the fix; scoped ESLint clean (7 pre-existing `generate-chunked.js` lint errors at :899/:923 predate this work — not touched).

**Next verification:** restart the backend onto ≥ `fc4a02ce` and rerun P1r/P4r (no acceptance needed). If exactness still fires, the new log line names the failing emitted line verbatim.

### Session 8: rounds 3c–3n — the placement gate chain, walked and closed (2026-11-14)

Six live iterations (3c→3n, all fail-closed, drafts byte-identical throughout, nothing accepted) walked the populated-draft placement chain layer by layer. Each round's diagnostic pinpointed the next gate; each fix is regression-covered. Fix commits in order: `66c613e6` (full-line exactness diagnostics) → `d2679083` (matcher strips inline `<em>` markup; verbatim kept-line inheritance; link-inclusive restyled matching) → `9186e6b2` (kept line ≠ duplicate; weekly-cell duplicates scoping) → `fc4a02ce` (weekly exactness prior-resolution; missing-year wording) → `33955268` (weekly-cell normalize: split fused emissions + dedupe repeated identities) → `02c5a0e7` ("selected book(s)" phrasing classified as reference-add; planner/reviewer aligned on the references cell) → `7fa92190` (the add intent anchors when the classifier returns no verb) → `85af082e` (plan-review JSON-feedback retry; reviewer prose never reaches instructors) → `09349e88` (value-stage split-repair; second CoT-leak path closed) → `40440c12` (repair covers replace_text and marked values) → `6fa44b91` (finalizer splits fused citation lines at the exactness boundary).

**Round-3n final verdict: P1r and P4r both PASS** — `referenceAction: "add"` confirmed, plan-review/identity/duplicates/exactness/bibliography-membership all passed silently (zero mechanical gate errors in the whole backend log), and both runs ended in the **honest strict-assessor refusal** with the draft byte-identical: the selected strong book was judged unsupported for the requested weeks (verdict re-anchored after bounded re-quote, then downgraded — quote missing/trivial/non-contained) and the weak book was refused without being forced. The user-facing message is the server-authored honest-refusal text; no prose leaks anywhere.

Residuals after Session 8: (a) the finalizer split-resolve is offline-proven (round-3m fused line) but was not exercised live in 3n because the model emitted clean lines that round — it is diagnostic-instrumented if it ever fires; (b) defect 5 (stuck composer after a transient poll 500) remains open; (c) references-only runs still under-explain an unused selected book in the durable summary (round-1 C2 PARTIAL); (d) the UI hydrates only the latest pending proposal; (e) the missing-year wording fix (`fc4a02ce`) is unverified live post-fix. The deterministic fast-path / exit-gate consolidation remains the recommended structural follow-up for the planner/reviewer model-behavior layer (rounds 3e–3h showed reviewer misjudgments are the long tail), but the placement scenarios now fail safe with honest, per-book, user-visible reasons.

### Session 9: round-4b/6/6b — the extended matrix, green (2026-11-15)

Rounds 4b/6/6b (worktree `40440c12`→`a2351532`) extended the matrix to the untested scenarios and closed the strategy-layer defects they exposed:

- **Anchor stress: all PASS live** (S1 negation, S2 removal phrasing, S3 question — `referenceAction` stayed "none", no forced adds; the tightened 2bf2de74 anchor held). S4 no-selection control degraded gracefully to an ordinary catalog add.
- **B2 (multi + AUTO + populated + exclusive): PASS** — every new citation came from the 3 selected books; no quota-filling.
- **B3 fix confirmed live**: SAR append of the selected strong book, 8 existing entries preserved (round-4b's silent no-op is fixed by 3bab042e).
- **Missing-year wording: fix confirmed live** — "1 without a publication year in the catalog", never "published before 2019".
- **Three new strategy-layer defects found and fixed**: B1 (request-strategy force-widened targets to the bibliography section on any add → deterministic 422 loop on learning_plan-only scope; fixed by `d7ef357d` facts + no-widen, confirmed live round-6b), B4-half-1 (named-weeks replace leaked past the merge into bulk regeneration — the facts now bind the planner: `a2351532` makes named-weeks override the preserve heuristic, confirmed live round-6b), B4-half-2 (NULL-year selection silently dropped on the operations path — `e2e9cff5` shared drop accounting + operations-boundary emission, wording confirmed live).
- **One live residual moved, not closed**: round-6b B1 refusal is honest but means the strict assessor judged all 3 strong books unsupported for the requested weeks under deepseek-flash — the assessor-judgment quality is the remaining model-layer variable. Also still open: defect 5 (stuck composer), the round-1 C2 PARTIAL references-only summary, UI single-proposal hydration, and the plan-reviewer CoT-leak clean-error path is live-verified only via its absence.

Round-6b evidence: `/tmp/opencode/retest-r6b/`; round-4b: `/tmp/opencode/retest-r4b/`. The wb/hy4free worker-agent path is available for future fix-building (user-scope `~/.zcode/agents/worker-hy4free.md`, model `…/wb/hy4free$enabled`) but OOM-crashed the 7.6GiB box twice before completing — use only with dev servers fully stopped and memory headroom confirmed. `worker-booktest.md` (alternate model) exists for browser testing when the primary agent hits quota.

### Session 10: rounds 7–8d — import + apply-time + workflow coverage (2026-11-15)

Evidence: `/tmp/opencode/retest-r7/`, `retest-r7b/`, `retest-r7c/`, `retest-r8/`, `retest-r8c/`. All drafts byte-identical throughout; every live proposal left unapplied (and the risky ones explicitly set REJECTED); `ai_config` verified back on `wb/deepseek-v4.1-flash-sg`.

**Imports (4 DOCX):** ITA-315 and IT-4113 imported cleanly (3 and 7 unmapped sections); Web-System-3-old was correctly refused by the instructor-assignment gate (403 — not a defect); IT-316 failed first at the mapper output cap (20000-token truncation, `finishReason=length`), fixed in `a649a0a8` (cap → 50000), after which it imported successfully (30 rows / 10 unmapped / 0 warnings) once the occupied placement was freed. **Fix shipped: `a649a0a8`.**

**Apply-time (round-7 Phase C, user-approved):** expiry gate refuses stale proposals cleanly (410, no partial apply); field-level decisions merge correctly with receipts; drift conflict is section-fingerprint-scoped (unrelated-section edits allowed and preserved, target/dependency edits 409); provenance re-check passes. **Defect found (open): apply refusals are silent in the UI** — 410 expiry and 409 conflict responses never render; the Accept control stays clickable. Reproduced 3×.

**Workflow coverage (rounds 8a–8d):**
- **Revisions (R1) and repo-revision (R2): BLOCKED by data/process, not by code** — no "New Revision" UI path; Submit-for-Review needs PC/Dean review; the clone has **0 approved syllabi** to revise from. These surfaces remain unverified live.
- **Linked update (L1) and count+books (C1): completed, no code defect** — count arithmetic exact (3 added, no duplicates), but quality observations on proposed-only output (topic landed on Week 8 not Week 3; the three added refs were not about the requested topic; the selected books were not cited). Model-quality, not gate failure.
- **Web + books (W1):** mixed intent not classified as web because **web discovery is disabled in this environment** (`webReferenceCapability()` false: non-DeepSeek baseUrl + no search key). Honest shortfall, no invented URL. Untestable here.
- **View quotas (W2):** PASS — selected books cited into the additional-reference view, existing entries preserved, imported raw bibliography not double-counted, no quota-filling.
- **wb/hy4free as generation model (W3):** **incompatible** — gateway accepts the model but returns empty content (`Provider returned busy/non-JSON payload (len=0)`), so the deterministic fail-fast fires; draft untouched. `ai_config` restored and verified.
- **Final cross-case on the imported structure (W4):** exclusive + named weeks + imported draft. No proposal, draft byte-identical, no D1 reproduction — **but the clarification text misreports the target**: "The request targets suggested_additional_references…" for a prompt that says "Weeks 4-5 of the Learning Plan". Root cause: `request-strategy.js:486-493` runs the `selectionBound` guard against the full `targetKeys` (which still carries the widened bibliography key) even though the named-week facts have already scoped the rows; the guard fires before planning.

**Defects open after Session 10 (in priority order):**
1. **D1 (imported drafts, empty references cells):** a reference-add prompt on the imported IT-316 draft produced a durable proposal that filled `resources_materials` on all 8 rows plus two extra content cells (11 out-of-scope writes). Root: `strategy=regenerate_sections` + `fillMissingKeys=["learning_plan"]` treats every empty cell as fillable. The proposal was REJECTED; draft untouched. Evidence: `/tmp/opencode/retest-r7c/results.jsonl`. **FIXED in `4b09358d`** — see Session 11.
2. **W4 clarification misclassification:** the selection-bound guard reports the widened bibliography target instead of the named section/week scope. **FIXED in `3699b164`** — see Session 11.
3. **Apply refusals silent in the UI** (round-7 DEFECT-1): 410/409 responses never rendered; Accept stays clickable. **Still open.**
4. **Mapper message fidelity:** the IT-316 502 surfaced as a generic "Internal Server Error" in the UI (backend message was precise). **Still open.**

### Session 11: D1 + W4 fixed and live-confirmed (2026-11-15)

| Commit | Fix | Regressions |
| --- | --- | --- |
| `4b09358d` | **D1**: new `writableFields` fact (a pure add/replace request maps each targeted section to its citation column); `buildFillPlan` filters `fillMissingKeys` through it; `preservedContentKeys` protects a `writableFields` section so the merge's column filter applies instead of the whole-section array replacing unrelated empty cells. Root was `buildFillPlan` (~L411) emitting `fillMissingKeys=["learning_plan"]` with no column facet plus `mergeMissingGeneratedContent` (~L1033) only filtering when `fillFieldKeys` was non-empty. | `ai-request-facts` +3 (live D1 merge assertion: only `.references` cells change; explicit content-fill control) |
| `3699b164` | **W4**: `namedSections` fact exposed; the `selectionBound` guard (was L486–493) compares the request's EFFECTIVE targets — prose-named sections/weeks — instead of `targetKeys` still carrying the widened bibliography key. A classifier-only target the prose never names still stands. | `ai-request-facts` +3 (exact W4 prompt shape: no clarification, Weeks 4-5 rows pinned; control: a genuine bibliography request with a learning_plan selection still clarifies) |

Suites at HEAD: `ai-request-facts` 18/18, `request-strategy` 46/46, `ai-intent-authority` 6/6, `ai-operation-references` 13/13, `ai-topic-citation-contract` 78/78, `ai-book-selection-section-scope` 6/6, `ai-update-generation-pipeline` 24/26 (the 2 documented pre-existing failures). Each new regression verified failing against the un-fixed source.

**Round-9b live confirmation: both PASS on the refusal clauses.** D1-live and W4-live each ended in an honest assessor evidence refusal with the draft byte-identical (48 learning-plan cells compared field-by-field). Neither failure signature reproduced: no out-of-scope content-cell writes (D1), and no "targets suggested_additional_references" clarification (W4 — the run reached `operation_ready: 2 operation(s) validated in Learning Plan.`). The D1-live plan-scope line also shows the fix in effect: `fillFieldKeys:{"learning_plan":["references","time_frame"]}` (previously `{}`).

**Honest limitation:** because both runs refused on evidence, neither fix's POSITIVE proposal path was exercised live (no durable proposal to inspect for D1; no completed scoped proposal for W4). The regressions and the plan-scope evidence cover the mechanical behavior; a positive live run would need evidence the assessor accepts for those weeks. Also verified: my earlier premise that all content cells were empty was wrong — 30 content cells are populated (only `references` and `resources_materials` are 8/8 empty), which makes the no-out-of-scope-writes result stronger, not weaker.

### Session 12: A-list closed (2026-11-16)

| Commit | Fix |
| --- | --- |
| `1fe7404b` | **A#1 apply refusals surfaced**: 410 gains `isExpired`; `acceptPendingKey`/`acceptAllPending` route every refusal through `showApplyRefusal` (type-specific sonner toast: conflict/expired/locked/generic, server `error` as description) and `dropRefusedProposal` (clears `pendingByKey`/`pendingRevisions`/`currentProposal`, so the dead review surface disappears — unrecoverable-by-click). Regressions: 409 + 410 produce a visible error and clear the pending state; a fresh generate→accept cycle works afterwards. |
| `abe8a2b9` | **A#2 import message fidelity**: premise corrected — the frontend already propagated `json.message`; the 5xx mask at `backend/src/shared/middlewares/error.js:16` (`err.expose !== true → "Internal Server Error"`) was the real gate. The two deterministic mapper 502s now set `error.expose = true` (the pattern used by `semantic-mapping.js` / `repository-standards.js`); the catch-all wrap stays masked. Duplicated inline JSON parsers in the import actions replaced with `readApiError`. Backend 9/9, frontend 22/22. |
| `3d4e65fd` | **Poll resilience** (from the user-reported stack trace): the unguarded `getSession()` pre-check in `getSyllabusGenerationJob` threw out of the server action on a transient auth-fetch failure, 500ing the poll and locking the composer while the backend job completed. The pre-check is now non-fatal for polls (the job fetch's 401 remains authoritative), transient auth retries widened, and clean-null sessions still short-circuit. |

**A#3 positive-path attempt: refused again, and the reason is POLICY, not a defect.** The IT 1211 baseline's Section VI holds 8 entries with too few campus (Koha) citations; `KOHA_MIN_CITES = 10` plus `total_limit_exceeded` make a new Weeks 2-3 citation impossible for a Zenodo-sourced book (`grounding_gap: campus_minimum_unmet_or_unresolved, total_limit_exceeded`; throw site `reference-postprocess.js:743` — `mapping.sources.length !== citations.length`). The scope line was correct (`coverage:"selection"`, `includeKeys:["learning_plan"]`), so this is a citation-grounding outcome, not a scope defect. The positive path for D1/W4 therefore **remains unconfirmed live** and needs a draft whose bibliography can absorb a campus-cited addition (or a week whose topics already have an accepted mapping and room under the reference limit).

Archive note from A#3: the UI has no unarchive control and the backend has no unarchive endpoint; the case used a guarded transaction (archive the sibling IT-316 draft, unarchive IT 1211, then reverse). Net state restored; both drafts verified.

## 5. Existing implementation: verify before extending

## 5. Existing implementation: verify before extending

### Weekly planner

`references/topic-citation-planner.js` now processes priority queues in waves within each source pool and uses the existing assessment run. Focused tests cover genuine refusal followed by another candidate, three supported sources, cross-week fairness, dual-tag dedupe, and empty-exclusive fallback. Review cross-pool fairness, evidence fingerprint reuse, cached/unavailable decisions, budget/cancellation, and interactions with proposal/replacement rounds. Do not increase request-wide budget or retry refused evidence to fish for support.

### Selected records and policy

`ai.service.js` resolves selected database rows before the authorized-operation early returns. As of `af65adb7`, selection applies only when `selectionScopeApplicable()` says the authorized scope (or, for whole generation, the template) can cite a book and the request is not a formatting-only `reformat`; non-citation/outline scopes report books as `out_of_scope` and never seed or inject them. Remaining: seeding logic is still duplicated between the chunked path (`generate-chunked.js`) and the single-call path (`seedPriorityBooksIntoEvidence`), and year/evidence partitions are not consolidated into one adapter. Verify missing IDs and empty eligibility cannot open unrestricted paths under every route.

Evidence-store `retain()`/`read()` must agree on `courseContextFingerprint`, source policy, and reconciled effective `yearFloor`. `citation-policy.js` now exports `reconcileCitationRequest()` to avoid a second extraction for operations. Do not reinterpret the planner's `selectedBooks` option (exact authorized records) as priority IDs.

### Reference-only and operations

`section-reference-postprocess.js` adapts selected records to the existing catalog verification text without appending fake lookup events to the original collector. In exclusive mode, it checks new lines against selected records and restricts the repair pool. This is a conservative initial guard, not complete evidence of correct list-only behavior. In particular:

- Test existing unselected authored citations, unchanged Tools and mixed categories, formatting-only edits, RefId/HTML cases, shared catalog aliases, empty eligible sets, year floors, retries, and exclusive filtering **after** all normalizers.
- Check whether the outage backstop or normalization removes retained existing authored content; exclusivity is not permission to delete it. Reject or preserve according to existing authorization, never silently replace.
- Explicit web additions remain governed by existing web authorization; do not use them to escape an empty exclusive book set.

`operation-run.js` receives selected records, filters unselected lookup results in exclusive mode, and can generate insertions using eligible selected records. It currently validates `insert_text` specially; audit `replace_text`, full-list operations, and legacy `operationVersion !== 3`. Ensure unselected source replacements cannot bypass restriction while identity-preserving formatting remains valid. A selected book must not satisfy an explicitly unrelated topic merely because it is selected. The current selected record is made available in the model context; verify whether deterministic/server-side relevance gates are sufficient before treating this as complete.

`finalizeScopedCitationGroups()` validates changed weekly citation cells using exact sources. As of `311637ea`, exclusive mode also rejects a NEW citation line in a free-text reference/resources section (bibliography `replace_text`/whole-list replacements) that is not backed by a selected record; lines present before the edit are retained. Remaining: the weekly-cell guard compares added citation lines with previous lines by string, so identity-preserving style changes/aliases need explicit tests; preserve existing sources without authorizing extra writes.

### SDG and schedule recovery

`generateChunkWithRetry()` is reused by single-call generation, with `generateAttempt` injection preserved for test seams. It already has bounded JSON/schema/provider/tool-budget logic. Do not stack another retry ladder or enqueue nested semantic work into a saturated queue.

Generated SDG values are strictly validated through `documentContext.validate()` inside chunk and single-call quality-retry opportunities. Confirm generated `_sdgIds` malformed strings, scalar/object, valid serialized arrays, out-of-course official IDs, failure exhaustion, locked fields, annotation ownership, and no bad persisted proposal. Never silently turn invalid values into `[]` or use tolerant `readSdgIds()` as validation.

The mapped-week quality check catches a week written in another cell, but full schedule overlap/gap/reversal/term validation must still be moved or reused before the existing retry and before frozen citation requirements. Preserve CARE compatibility, current legitimate partial-edit rules, and never restamp weeks.

### Diagnostic summary

`assessmentRun.selectionDecisions` currently collects priority decisions and fresh proposal metadata can store `selectionSummary`. The current UI displays this in loop review and shows `citation_selection` events on completion. This is **not** the complete agreed feature:

- distinguish not found, source/title/ID/year exclusion, no judgeable evidence, actually refused, unavailable, capacity-limited, budget-limited, and out-of-scope;
- distinguish support from final selected/rendered citation and additional-reference-view presence using final validated mapping/identity, not title substring matching;
- include authorized operations and reference-only sections, proposal recovery and older proposals with no metadata;
- do not create a new database table, new citation coverage contract, saved source default, or duplicate unbounded evidence/model output;
- do not claim every candidate was assessed or that results were applied when they are only proposed.

## 6. Test state and known failures

Focused results from this remediation (historical outputs, not a guarantee of the current checkout):

- `node --test tests/ai-book-selection-priority.test.js`: **18/18 passed** after candidate waves, fairness, dual-pool dedupe, and empty-exclusive tests.
- `tests/ai-reference-count.test.js` and `tests/ai-operation-references.test.js`: **16/16 passed** at the reference-only exclusive checkpoint; operation suite later passed **8/8** with selected-record insertion.
- `tests/ai-row-quality.test.js`: **9/9 passed** after the non-coordinated fixture fix.
- `tests/sdg-semantic-mapping.test.js`: **24/24 passed** after location diagnostics.
- Frontend `test/ai-schedule-review.test.tsx` and `test/generation-status-selection.test.tsx`: **6/6 passed**; frontend `npx tsc --noEmit` passed at the relevant checkpoint.
- Earlier broader citation/operation/schedule/SDG focused run: **193/195 passed** before the row fixture fix. The other failure was `replay: a coordinated full generation runs the assisted path end to end`, which expects component decomposition instead of the current week-scope unit. Verify intended test contract before changing it.
- Full backend run before the retry-injection fix: **1,483 tests, 1,435 passed, 41 failed** (remaining results include skipped/cancelled as reported by Node). Log: `/tmp/opencode/book-selection-backend-tests.log`. Some failures were caused by the retry-seam regression and many others have not been compared to the original baseline. Do **not** call all 41 pre-existing.
- After `ea9c5df5`, `tests/ai-update-generation-pipeline.test.js` passed **22/24**. The two remaining failures are `Real Learning Plan fields append three distinct rows and reject unchanged regeneration without persistence` and `RF01/RF02: reference generation grounds three additions and preserves adjacent lists; missing catalog evidence rejects`. Both logs show the test fake returned `newRows`/`refIds` when a citation-policy schema was requested. Investigate baseline versus a genuine extra call before modifying tests. Log: `/tmp/opencode/update-pipeline-after.log`.

### Pinned-baseline comparison (2026-11-13, resolved with evidence)

A clean worktree at the pre-remediation commit `592c4c05` was created at `/tmp/opencode/baseline-592c4c05` (root `node_modules` and `backend/node_modules` symlinked to the same shared targets the main tree uses). Full `npm test` was run on that baseline and on application HEAD `0afac1cb`:

- **Baseline `592c4c05`: 1452 tests, 1405 passed, 40 failed, 7 skipped** (`/tmp/opencode/full-baseline.log`).
- **HEAD `0afac1cb`: 1484 tests, 1440 passed, 37 failed, 7 skipped** (`/tmp/opencode/full-head2.log`).
- Exact failure-name diff (`comm`): **no failure is new to HEAD**. Four baseline failures do not appear on HEAD and one HEAD failure does not appear on baseline; all were investigated as below, not assumed pre-existing.
- The two `ai-update-generation-pipeline.test.js` failures (`Real Learning Plan fields …`, `RF01/RF02 …`) reproduce **identically at `592c4c05`** (same `AI output failed validation` text, 22/24). The offending `resolveCitationRequest()` calls in `finalizeScopedCitationGroups` and `update-run` were introduced by `6505c7ab` (an ancestor present on `main`), and the tests were authored at `3b74b783`. They are **pre-existing on `main`, not regressions from this branch**. They do reflect the Phase 1 authorized-operation policy gap: the v2 `operationVersion` path has no reconciled `citationRequest` in group metadata, so finalization makes an unbudgeted extraction call.
- The single failure appearing only on HEAD, `engine: filled fixture gains explicit non-bold in conditional-bold tables, authored bold survives` (`fail-loud-contract.test.js:408`), was investigated deterministically (3/3 fail on HEAD, 3/3 pass on baseline, with clean `/tmp`). The test file, `docx-table-plain.js`, the DOCX fixture, and the full docbuilder dependency graph are **byte-identical** between the two revisions (none are in the remediation diff). A fresh worktree at the **same HEAD commit `0afac1cb` passes** the test. Root cause: the main working directory's `backend/.env` sets `DOCBUILDER_PATH=/opt/onlyoffice/documentbuilder-9.4/docbuilder`, a newer binary that emits shifted `w:styleId` values; worktrees without `.env` use `/usr/bin/onlyoffice-documentbuilder`. Overriding `DOCBUILDER_PATH=/usr/bin/onlyoffice-documentbuilder` in the main tree makes it pass. This is a **pre-existing environment configuration artifact**, not a code regression.
- **Conclusion: the remediation introduced zero full-suite regressions.** Remaining failures are pre-existing/main-branch or environment-config dependent. Do not "fix" them by weakening production validation or editing the failing fixtures; the Phase 1 authorized-operation policy work should address the two pipeline failures at the wiring level.
- A second full `npm test` at `af65adb7` reported **1503 tests, 1459 passed, 37 failed, 7 skipped** (`/tmp/opencode/full-head3.log`).
- A third full `npm test` at `d2f10b19` (after all session-2 feature/fix commits) reported **1505 tests, 1461 passed, 37 failed, 7 skipped** (`/tmp/opencode/full-head5.log`). The exact-name diff against the baseline again shows the sole HEAD-only failure is the `DOCBUILDER_PATH` environment artifact above; the four baseline-only entries are environment/order-dependent and did not reproduce. **No code regression from the remediation.**
- **Cautionary example (schedule contiguity):** commit `d6f5f00d` initially made `generate-chunked` call a new `findScheduleContiguityDefects` unconditionally; because several coordinated/replay suites stub `./output-quality` without that export, a full run jumped to **60 failures** (`/tmp/opencode/full-head6.log`). Commit `175e92fe` guards the call with `typeof === "function"` (the strict `buildScheduledBlocks` still validates later). The final full `npm test` at `175e92fe` reported **1510 tests, 1466 passed, 37 failed, 7 skipped** (`/tmp/opencode/full-head7.log`), again with the only HEAD-only failure being the `DOCBUILDER_PATH` artifact. Always diff the full failure set against the pinned baseline after touching generation internals.
- Frontend `npx vitest run test/`: **210 passed, 2 failed**; both failures (`generation-job-clarification`, `topic-sdgs`) reproduce identically at baseline `592c4c05` and are unrelated to the selection work. Frontend `tsc` and ESLint on changed files pass.
- Focused suites added this session all pass: `ai-selection-outcomes` (11), `ai-sdg-retry` (2), `ai-single-call-sdg-retry` (2), `ai-chunk-retry-seam` (3), the new `ai-topic-citation-contract` whole-bibliography guard (76/76), the `ai-update-generation-pipeline` inert-selection wiring test, and frontend `section-ai-diff-suitable-readings` + `ai-schedule-review` + `generation-status-selection` (7/7). Scoped ESLint and frontend `tsc` pass.

Clean up the temporary diagnostic/worktrees (`/tmp/opencode/baseline-592c4c05`, `/tmp/opencode/head-fresh`) before integration; they are outside the repo and untracked.
- Scoped ESLint passed for changed service, section postprocessor, operation engine and tests at relevant checkpoints. Linting `topic-citation-planner.js` reported an existing-looking `no-unsafe-finally` at approximately line 920 in an unchanged part of the file; verify against baseline. `git diff --check` had passed at checkpoints.

**Next verification:** rerun the focused suites at current HEAD, then compare exact full-suite failures to a safely isolated baseline checkout or existing trustworthy baseline logs. Do not discard this branch or use destructive git commands. Run frontend tests, type check, and relevant lint/boundary checks. Previous handoff counts such as 698/6 and 206/2 are historical and cannot substitute for a current baseline.

## 7. Browser retest: not run, harness still needs work

The user previously required the browser-testing subagent to use **`omniroute/cx/gpt-6.1-terra-medium`**, record the application's actual generation model separately, record exact prompts/books/scopes/results, and complete the agreed sequence without repeatedly asking to continue. The user expressly authorized that testing-subagent workflow. Preserve it when executing the retest.

Use **only** database `syllabus_catalog_prod_clone_20261103`; every direct DB script must guard with `SELECT current_database()`. Never use `cspc_sam`. Existing user-created drafts are IT 101 `cmweqphg30001u9seyysrzc3i` and IT 1211 `cmweqs6rl0002u9senxnps20m`; check present state before using them. Deleted old seed drafts must not be recreated automatically. A populated preservation/formatting baseline requires separate approval.

`backend/tests/manual/book-selection-browser-harness.cjs` is improved but **not yet suitable as a trusted retest without further verification**:

- It now uses `prisma.syllabusAiUpdate`, unique run files/screenshots, exact `data-book-id`, and an 18-case list, but it has not been run against the current UI.
- Validate UI selectors, actual model endpoint/request interception and payload shape. The `page.on("request")` listener captures a POST to a URL containing `generate-syllabus`; this may miss a Next server-action submission or capture the wrong transport. Explicitly compare actual submitted selected IDs, exclusive flag and resolved scope to expectations before declaring a valid case. Redact credentials, cookies, tokens and personal data.
- Capture terminal raw response, request/job/proposal IDs, elapsed time, events, correct proposal `groups[].targetSection`, string/array changes, and `metadata.referenceMapping`. Saved draft contents are not generated proposal contents until apply; generation completion is not an applied update.
- The harness's `dbState()` still has fixture-specific field names for plan rows. Generalize or clearly flag unknown mappings, and link the exact proposal to the request rather than relying on latest rows.
- Ensure screenshot/error handling and append-only summaries work across processes; the current summary is keyed by process ID and may not be globally unique over time.
- Exact result IDs are now exposed on the card. Validate the `data-book-id` selector and record IDs rather than selecting by ambiguous title. Test absence of a selected result and ambiguity fail closed.
- Recheck course/setup snapshots, scope names, exclusive checkbox and per-syllabus `sessionStorage`; A2 must prove no draft write. Run serially, recover polls without duplicate submissions, and distinguish attempt, harness, terminal, and semantic outcomes.
- Run B1–B7, C1–C5, D1–D4, E1 plus A2 and targeted exclusive-empty/populated-operation tests. Do not compare different generated schedules as a paired assessor experiment or rerun to inflate citation counts. No citation for genuinely unsupported evidence can be correct.

## 8. Recommended next work, in order

1. **Validate and correct current commits before broadening the feature.** Run focused production-wiring regressions and baseline comparisons; pay particular attention to exclusive reference lists/operations, existing content preservation, the injected retry seam, SDG and schedule retry acceptance, and user-visible diagnostics.
2. **Complete shared selected-source preparation and scope parity.** Applicability is now derived from the authorized scope (`af65adb7`). Remaining: consolidate the duplicated chunked/single-call seeding into one narrowly owned adapter and match evidence partitions/year floors; add service-level tests for early authorized returns and reference-only generation.
3. **Finish exclusive enforcement without expanding scope.** Reference-section whole-bibliography replacement is now guarded (`311637ea`). Remaining: the identity-preserving style-change/alias case for weekly cells, reference-only retry/repair edges, and older `operationVersion !== 3` paths; keep Tools and explicit web operations separate.
4. **Finish outcomes and UI.** Final validated weekly uses and reference-list/suitable-reading appearances are now derived (`a7956be4`, `864854a4`) and suggested readings render (`e2736f85`). Remaining: surface outcomes in the scalar (non-loop) reference review and when recovering older proposals; ensure event messages do not overclaim.
5. **Finish recovery and real regression coverage.** SDG retry (chunked + single-call), the single-call JSON retry seam, and whole-schedule contiguity recovery (`d6f5f00d`) are now covered. Remaining: tool exhaustion / abort / queue-ownership regressions; reproduce any annotation producer/consumer mismatch before changing its trust gates; broader legacy `operationVersion !== 3` reference paths.
6. **Repair and verify browser harness**, complete agreed controlled serial retest, then run full backend/frontend suites and report exact remaining baseline failures. No automatic apply, catalog refresh, rebase, merge, or push.

## 9. Branch/integration state

- Application branch was at `5c4f66da` before this handoff; after sessions 2–3 it is at `1e00aa49`. Local `main` was last observed at `2f534ace`; `git rev-list --left-right --count main...HEAD` returned **11 main-only / 73 feature-only** commits as of session 3. Main-only work is largely book-sync/admin. Recheck before making any integration decision.
- The application working tree was clean before writing this handoff. This handoff is new user-requested work; inspect its Git status and commit it if following the user's instruction to commit completed units.
- Fallow walkthrough of the earlier feature validated four graph anchors without stale/rejected anchors; it did **not** prove semantic correctness. No additional review is implied by the commits above.
- A meaningful completion report must say which tests were run, the exact remaining failures and whether they reproduce on the pinned baseline, whether browser scenarios actually ran, and any remaining scope or evidence gaps. Do not claim completion based only on narrow tests or commits.

---

# Session 6 continuation — 2026-11-13 → 2026-11-16

Everything below is **newer** than sections 1–9 above. Sections 1–9 describe the branch state at `1e00aa49`; the branch has since moved to `a5eb0a25`. Read this section first; treat the earlier sections as history.

## 10. Where the branch is now

- Branch `feature/user-book-selection`, worktree `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`.
- Application HEAD: **`a5eb0a25`** — `fix(ai): split-aware exclusive guard keeps prior fused fragments`.
- `git rev-list --count main..HEAD` = **116 commits**.
- `git status` is **not** clean: `frontend/next.config.ts` is modified (adds `proxyTimeout: 120_000` under `experimental` — an uncommitted local dev tweak), plus a large pile of untracked scratch files (`.probe-*.mjs`, `backend/scripts/tmp-*`, `backend/scripts/routing-eval/`, plan/report markdown, `skills/`). None of these are application logic. Decide deliberately whether to keep or delete them; do not blindly commit them.

## 11. Commits added in this session (newest first)

Policy + guards (the session's actual code changes):

| Commit | Subject |
|---|---|
| `a5eb0a25` | fix(ai): split-aware exclusive guard keeps prior fused fragments |
| `e1995dd5` | Use campus citation minimum for reference rebuild shortcut |
| `1b7c695e` | Lower campus citation minimum to six |
| `abe8a2b9` | fix(syllabus-import): surface the backend's precise import failure message in the dialog |
| `1fe7404b` | fix(ai): surface apply refusals in the UI and retire the dead review surface |
| `3d4e65fd` | fix(ai): keep generation polling after transient auth fetch failures |
| `3699b164` | fix(ai): the selection-bound guard compares the request's effective targets |
| `4b09358d` | fix(ai): a reference add may only write the reference cells it requested |
| `a649a0a8` | fix(syllabus-import): raise the mapper output cap — 20000 tokens truncated again on the largest import |
| `a2351532` | fix(ai): named weeks bind the weekly citation planner to those rows |
| `e2e9cff5` | fix(ai): honor scoped rows on ownership drift, and report selected-book drops on the operations path |
| `dc8e8ab1` | fix(ai): deterministically fall back to whole-cell replacement on a weekly reference anchor failure |
| `3bab042e` | fix(ai): an add to a named bibliography routes to the append-capable engine and refuses honestly |
| `b4c5a056` | fix(ai): scope a named-week replace to those rows' cells, not the whole column and Section VI |
| `d7ef357d` | fix(ai): extract request facts once and stop widening a named-section add to the bibliography |
| `2bf2de74` | fix(ai): the selected-book add anchor needs the noun AND an affirmative add-verb |
| `6fa44b91` | fix(ai): split fused citation lines at the weekly exactness boundary |
| `92b8d19e` | fix(ai): bind each weekly source once when the merge duplicates kept lines |
| `33955268` | fix(ai): dedupe repeated records in weekly citation cells, and log every exactness failure mode |
| `5e897c78` | fix(ai): a weekly source may repeat across weeks — scope the duplicates guard |
| `7fa92190` | fix(ai): anchor the selected-book add intent when the classifier returns no verb |
| `02c5a0e7` | fix(ai): recognize selected-book phrasing as a reference add, and align planner/reviewer on the references cell |
| `40440c12` | fix(ai): extend the citation split-repair to replace_text and marked values |
| `09349e88` | fix(ai): split concatenated citation emissions, and stop interpolating reviewer prose on rejection |
| `85af082e` | fix(ai): retry the plan review on a prose response and stop leaking it to instructors |
| `66c613e6` | fix(ai): log full lines at the weekly exactness boundary |
| `d2679083` | fix(ai): citation matching tolerates inline markup, and kept-line inheritance uses full link composition |
| `fc4a02ce` | fix(ai): restyled kept lines keep their identity at the weekly boundary, and missing-year drops say so |
| `9186e6b2` | fix(ai): a rewrite that keeps a cited line is not a duplicate addition |
| `4e499b7d` | fix(ai): give operation planning the selected-book identities |
| `dede0bf5` | fix(ui): recover a pending proposal's review after reload |
| `e8ad3921` | fix(ai): verify kept citations against the catalog, and render clean canonical lines |
| `8a187660` | fix(ai): enforce requested exclusivity at every final citation boundary |
| `1e00aa49` | fix(ai): persist the selection summary for citation sections that end empty |
| `4ab0175b` | fix(ai): derive suitable-reading outcomes from the planner's sourceId records |
| `27bf2db9` | fix(ai): gate exclusive reference postprocessing on the authorized citation scope |

There are also ~20 `docs:` commits recording live rounds (1db71bda, 14791438, 805d308f, d442a266, 23ccc229, b8b8d8f3, 30603650, a3229543, 7cbb53b3, 7959c40c, …). Read them for the round-by-round narrative; this section only summarises outcomes.

## 12. The policy change that unblocked the campus gate

`1b7c695e` changed `backend/src/modules/ai/references/constants.js`:

```
KOHA_MIN_CITES  10 -> 6      // campus-library minimum
SUPP_MAX_CITES   5 -> 5      // unchanged
REFERENCE_TOTAL_ENTRIES 15   // unchanged
```

Why: with a 10-cite campus floor, almost no scoped weekly edit could ever satisfy the gate, so every selected-book add died with `campus_minimum_unmet_or_unresolved` before the planner could even consider the request. Six matches what the real BSCS syllabi actually cite.

`e1995dd5` followed up so the reference-rebuild shortcut computes its target from the same campus minimum rather than the old constant.

**Verified live:** after this change the `campus_minimum_unmet_or_unresolved` event disappeared from the Weeks 2-3 and Week 4 runs. It can still appear when the planner genuinely cannot assemble six campus citations — that is the honest path, not a regression.

## 13. The split-guard defect and its fix (`a5eb0a25`)

Live round A#3b surfaced an interaction bug that only appears once the campus gate stops short-circuiting the run:

1. The model emits a fused citation line (two records concatenated).
2. The exactness boundary splits it into two lines (`6fa44b91`).
3. The exclusive guard then compares the **split fragments** against `priorCitations`, which still holds the **original fused string** — so the kept fragment looked like a newly-added, non-selected citation and the run 422'd.

`a5eb0a25` makes the guard split-aware: prior fused fragments are recognised as prior. Regression coverage is three cases — kept fragment passes, selected new passes, unselected new still 422s.

While fixing that, two **latent bugs** were found in the older split-repair path:

- `selectedBooks` was being populated with **strings** (the fragment lines) instead of **catalog records**, which would have failed the exactness/dedupe check even after passing the guard.
- The repaired cell text was written to `plan.rows` but **not** to `group.changes`, so a durable proposal would still have carried the fused text.

Both are fixed in the same commit. Validation: 3-case regression + 79/79 topic-citation contract tests.

## 14. Live evidence — what actually passed

The single most important result of this session: **the positive path works.**

**Green run** (job `316f69f4a39fb1ada1eb281b`, later superseded by `71d407c2…`):

- Prompt: `Add the selected books to Weeks 5-6 of the Learning Plan.`
- Selected source: Cisco Packet Tracer (`cmua6pvec021hfu8kj5qnmfaw`), exclusive ON, scope `learning_plan` only.
- Terminal state: **`done`**; citation plan `1 complete, 0 partial, 0 without support, 0 uncovered`.
- Durable proposal `prop_4ba3d69931bf8cf3b50a7ce6`, status `PROPOSED`.
- Plan scope line: `{"strategy":"operations","coverage":"selection","referenceAction":"add","referenceActions":["add"],"preserveExplicit":false,"fillMissingRequested":false,"includeKeys":["learning_plan"],"fillFieldKeys":{},"scopeKeys":["learning_plan"]}`

All five checks passed:

| Check | Result |
|---|---|
| (a) durable proposal with ≥1 changed `references` cell | PASS — one `insert_text` op |
| (b) every changed cell is `references` (D1) | PASS — `fields = {references}` |
| (c) cells outside the target row byte-identical (W4) | PASS — one `rowId` only, row index 3 |
| (d) exclusive: new citations are the selected book only | PASS — Jena 2023 Packet Tracer |
| (e) no campus-minimum / total-limit blocker | PASS for campus-minimum |

**Honest refusals are the correct behaviour, not defects.** Three documented refusals:

- **Weeks 2-3** (`Add the selected books to Weeks 2-3…`): `1 without support`, `1 uncovered`. Topic is "Network Models, Addressing, and Subnetting"; Packet Tracer does not cover it. Correct refusal.
- **Week 4** (`…to Week 4…`): `1 without support`, `1 uncovered`, `total_limit_exceeded`, `requested_addition_count_unmet`. Topic is "Basic Device Operations and Cisco Configuration" — superficially a good match, but the assessor found no supporting evidence edge. Correct refusal.
- **Weeks 5-6 reruns** (`71d407c2…`, and the determinism pair): `5 complete, 0 partial, 0 without support, 8 uncovered`, gap `campus_minimum_unmet_or_unresolved`, failure text *"The selected book was not added to learning_plan, suggested_additional_references: the request produced no new reference entry, so nothing was saved."*

**The lesson worth carrying forward:** topic similarity is not enough. A book is only installed when the assessor produces a supporting evidence edge for that specific component. Weeks 5-6 worked because Packet Tracer was **already cited there** — proven evidence, not a topic guess.

## 15. Open defects and open questions

### 15.1 `total_limit_exceeded` reports against the wrong base — NOT fixed

- **Origin:** `6505c7ab` (`feat(ai): coordinate syllabus generation with evidence-backed citations`, 2026-11-06) — present on `main`, predates the whole remediation. Not introduced by any commit in this session.
- **Only emitter:** `backend/src/modules/ai/references/topic-citation-planner.js:1161` — `finalLines.length > referenceLimit`.
- **The mismatch:**

  | Site | Base counted |
  |---|---|
  | `reference-postprocess.js:233` (`initialBibliographyCount`) | `bibliographyText()` — bibliography only |
  | `reference-postprocess.js:324` (`referenceLimit`) | `min(15, initialBibliographyCount + requestedCount)` — derived from the small base |
  | `topic-citation-planner.js:1160` (`finalLines`) | `sourceRegistryText` — bibliography **plus every weekly citation** |

  In weekly mode `referenceText` is `sourceRegistryText`, so `finalLines` counts strictly more lines than the limit was derived from. When `countMode === "add"` and `requestedCount` is set, the limit is small while the count is large — so the event can fire even with room to spare.

- **Measured reality:** an instrumented live run printed `{"referenceLimit":15,"weekScope":true,"sourceMembership":"weekly","bibliographyLines":7,"additions":0,"finalLines":7,"requestedCount":null,"countMode":"add"}` — `7 > 15` is false, so it did **not** fire there. The diagnostic patch was reverted; the working tree is clean of it. The bug is real but conditional on the parsed `requestedCount`; it has not been reproduced end-to-end.
- **Status:** **unfixed.** Suggested fix is to derive the limit and the count from the same text base (or use `totalLimit` — which `citation-selection.js:45` already computes as `max(referenceLimit, 30)` in week scope — in the planner's check too).

### 15.2 Instruction parsing is a model call and decides the whole path

`backend/src/modules/ai/references/citation-policy.js:12-21` (`resolveCitationRequest`) calls the model with `temperature: 0` to extract `countMode`, `requestedCount`, and `allowedSourceTags`. Those fields select the entire downstream path:

- `requestedCount` set → `referenceLimit = min(15, initial + N)` → arms defect 15.1.
- `allowedSourceTags` → determines campus vs backup search stages.
- Empty `instruction` → `defaultCitationRequest()`, a completely different route.

`temperature: 0` is **not** a determinism guarantee on a hosted API. This is the most likely explanation for the Weeks 5-6 variance (`0 campus/0 backup searches` → `done`, versus `8 campus/8 backup searches` → `failed`). Note the two runs were not byte-identical (`requestId` differs), so this is a strong hypothesis, **not** a proven cause. A deterministic fast path for plain instructions ("Add the selected books to Weeks N-M") would remove the variance for the common case.

### 15.3 Determinism measured, not assumed

Two consecutive submissions with identical content (only `requestId` differed) produced **identical** outcomes:

| Run | Status | Gap | Plan counters |
|---|---|---|---|
| `6d541f3f9be617bcb2a209d8` | `failed` | `campus_minimum_unmet_or_unresolved` | 5 complete / 8 uncovered |
| `7562d2687465cdb435b4cc20` | `failed` | `campus_minimum_unmet_or_unresolved` | 5 complete / 8 uncovered |

So short-horizon behaviour is stable. The earlier "same input, different outcome" claim was **wrong** — it compared a Week 4 request against a Weeks 5-6 request. Corrected here.

### 15.4 Untested matrix

Nothing below has been exercised live. Do not claim feature completeness without it:

- Multiple selected books (only one book ever exercised).
- `exclusiveBooks: false` with catalog discovery enabled.
- Replace and remove operations (only `add` was tested).
- A single request spanning multiple rows / multiple weeks.
- Bibliography mode (`sourceMembership !== "weekly"`).
- **Apply/accept** of a proposal — every run in this session was inspect-only. `1fe7404b` and `abe8a2b9` added the UI surfacing for apply refusals, but the apply path itself was never driven end-to-end with a selected book.
- Web-source selection alongside a catalog book.
- The `campus_minimum` honest-refusal path after 10→6 (seen, but not characterised across many drafts).

### 15.5 Full-suite baseline is red — and red on `main` too

`node --test "tests/*.test.js"` in the worktree: **1562 tests, 1517 pass, 38 fail, 7 skipped**.

Failure distribution by file:

```
9 academic-term.test.js            5 syllabus-policies.test.js
5 program-standards-migration      3 syllabus-deadline.test.js
2 fail-loud-contract.test.js       2 ai-update-generation-pipeline.test.js
1 each: template-section-regression, template-bindings, table-list-indents,
        syllabus-import-semantic-fields, run-format-inheritance,
        resource-content-scope, imported-lists, imported-formatting,
        ai-full-generation-performance, ai-coordinated-generation,
        ai-catalog-evidence-visible-drafting, ai-catalog-assisted-integration-replay
```

**Confirmed pre-existing on `main`:**

- `academic-term.test.js` on `main`: **9 fail / 10 pass** — identical count to the branch.
- The 7 AI-pipeline failures (`ai-update-generation-pipeline`, `ai-coordinated-generation`, `ai-catalog-assisted-integration-replay`, `ai-catalog-evidence-visible-drafting`, `ai-full-generation-performance`, `resource-content-scope`, `fail-loud-contract`) reproduce on `main`: **7 fail / 48 pass**.
- `syllabus.service.js` is **zero-diff** between `main` and this branch, so the `createDraft` failures cannot come from this work.

**Scoped suite is green:** `ai-book-selection-*.test.js`, `ai-selection-outcomes`, `ai-selected-book-drop`, `ai-citation-selection-refusals`, `ai-topic-citation-contract` → **145/145 pass**.

Conclusion: the branch does not regress the suite, but the repository baseline is not green and must not be reported as such.

## 16. Environment notes for the next agent (these cost hours)

- **Backend:** `cd backend && node server.js` (port 5000, log to a file). **Frontend:** `cd frontend && npx next dev` (port 3000, Turbopack).
- **The host reboots and wipes `/tmp`.** When that happened, `/tmp/opencode/retest-*` disappeared and both servers were down; two worker agents correctly aborted with `blocked-wrong-host` rather than improvising. Always re-verify `ss -tln | grep -E ':5000|:3000'` before blaming an agent.
- **Worker agents may be routed to a different machine** (`/home/ubuntu/projects/opencode-adapter`, DB `cspc_sam_migrated`). Every worker prompt must open with a host-verification block and abort on mismatch. This saved us twice.
- **Playwright MCP can vanish mid-session.** The HTTP API path is more reliable and needs no browser: authenticate via `POST /api/auth/sign-in/email` (`qa-instructor@cspc.edu.ph`), then `POST /api/v1/ai/generate-syllabus` and poll `GET /api/v1/ai/generate-syllabus/<jobId>`.
- **DB:** `syllabus_catalog_prod_clone_20261103`. Guard every connection with `SELECT current_database()`. Helper scripts live at `/tmp/opencode/retest-r12/db.js` (modes `status|in|out|baseline`) and `submit.js` — **both are in `/tmp`, so they are gone after a reboot.** Rebuild them.
- **Archive workaround:** the UI has no unarchive and the backend has no endpoint, so drafts are toggled with a guarded two-row transaction (target `archived=false`, sibling `archived=true`). **Always reverse it afterwards** and verify both rows.
- **Generation model:** `wb/deepseek-v4.1-flash-sg` in `ai_config`. Never change it for a test.

## 17. Suggested next steps, in priority order

1. **Fix defect 15.1** (limit base mismatch). Small, contained, and it removes a misleading instructor-facing message. Derive limit and count from the same base, or honour `totalLimit` in the planner.
2. **Add a deterministic fast path for plain add instructions** (defect 15.2) so `countMode`/`requestedCount` are not decided by a model call when the sentence is unambiguous.
3. **Walk the untested matrix in 15.4**, one case at a time, recording durable proposals and per-cell diffs as in section 14. Start with multiple books and `exclusiveBooks: false`, because those exercise the guard combinations most likely to be wrong.
4. **Drive one real apply/accept** end-to-end with a selected book — the only path never exercised.
5. **Do not chase the 38 baseline failures** unless the user asks; they are pre-existing and out of this feature's scope.

## 18. What must not be claimed

- Do not claim the feature is complete, fully tested, or ready to merge.
- Do not claim the positive path is reliable — it has been demonstrated once, on one draft, with one book, on one row pair that already cited that book.
- Do not claim the suite is green.
- Do not claim `total_limit_exceeded` is fixed.
- Do not merge or push without an explicit instruction.

# Session 7 — 2026-11-16 (Flaw A/B/C investigation)

This section is newer than sections 10–18. It records the live investigation of
Flaw A (`total_limit_exceeded`), Flaw B (instruction extraction), and the Flaw C
matrix. The provider was changed mid-session by the user: early runs used
`wb/deepseek-v4.1-flash-sg` (relay), later runs used
`mistral/deepseek-v4-1-flash-1017` (direct `api.mistral.ai`). Results are not
directly comparable across models.

## 19. Commits added (newest first)

| Commit | Subject | Scope |
|---|---|---|
| `7a50f9ed` | fix(ai): do not read a week label as a reference count | `reference-count.js` + regression |
| `00e92828` | fix(ai): use reasoning_effort instead of the DeepSeek-only thinking field | `llm-call.js` provider compatibility |
| `d8ca9f19` | fix(ai): resolve HTML-escaped citations in the exclusive weekly guard | `citation-matching.js` + two regressions |
| `882521c7` | fix(ai): compare total_limit_exceeded against the effective registry allowance | `citation-selection.js`, `topic-citation-planner.js` + two regressions |

## 20. Flaw A — reproduced deterministically, fixed

The code-level mismatch is confirmed and reproduced with the real planner:
- 8 bibliography lines + 8 weekly citation lines = 16-line combined registry.
- `requestedCount=1`, `countMode=add` -> `referenceLimit = min(15, 8+1) = 9`.
- `bibliographyLines=16`, `additions=0`, `removals=0`, `finalLines=16`.
- Before `882521c7`: `16 > 9` -> `total_limit_exceeded` (false positive; the
  rendered bibliography is 8 lines, within the 15-entry cap).
- After: effective week-scope limit `max(9, 30) = 30`; `16 > 30` false.

The fix adds `effectiveCitationLimit({ referenceLimit, weekScope })`
(week: `max(referenceLimit, 30)`; bibliography: `min(referenceLimit, 15)`) and
uses it in both `citation-selection.js` and the planner's gap check. Regressions:
`ai-citation-selection-refusals.test.js` (week-scope addition into a 16-line
registry accepted; bibliography scope still refuses above 15) and
`ai-topic-citation-contract.test.js` (real `planSectionReferenceCitations` with
`requestedCount=1`; verified to fail before and pass after).

**Live end-to-end:** not reproduced on these fixtures. The saved weekly citations
are a subset of the bibliography (main: bib 8, union 8; sibling: bib 14, weekly
0), so the combined registry never exceeds the derived limit in the saved draft.
A `regenerate_full` + add request hit an honest clarification ("This request both
rebuilds and adds to suggested_additional_references, which cannot both hold");
a bibliography-only add completed `done` via the operations path (planner not
reached).

## 21. Flaw B — measured variance

Five extraction calls per instruction on the old model, 15 calls total:
- "Add the selected books to Weeks 5-6..." -> `countMode=null,
  requestedCount=null`, tags all three.
- "Add the selected book and one additional reference to Week 4..." ->
  `countMode=add, requestedCount=1`, tags all three.
- "Add the selected books to Week 4..." -> `countMode=add,
  requestedCount=null`, tags all three.
Zero variance within the model. The routing classifier (`resolveRequestStrategy`)
also showed zero variance across two calls per instruction (12 calls).

**Model dependence:** the same positive-path instruction parsed as
`countMode=null` on `wb/deepseek-v4.1-flash-sg` and as `countMode=add,
requestedCount=null` on `mistral/deepseek-v4-1-flash-1017`. The extraction is
stable within a model but not portable across models.

## 22. New live findings

### 22.1 HTML-entity variant bypassed the exclusive weekly guard (fixed, `d8ca9f19`)

The model emitted `Routing &amp; Switching` where the prior cell used
`Routing & Switching`. `matchesFormattedCitation` normalized punctuation but not
entities, so the extra `amp` token broke identity resolution; the guard saw
`bookId: null` and rejected the selected, already-cited book as a new unselected
source. The fix decodes `&amp;`/`&lt;`/`&gt;`/`&quot;`/`&#39;`/`&nbsp;` before
tag stripping and tokenization. Regressions cover the matcher and the guard;
the guard test fails with the live message before the fix.

### 22.2 Week label misread as a reference count (fixed, `7a50f9ed`)

`parseRequestedReferenceCount` matched "Week 5 references" as "5 references"
and applied the campus-minimum replacement policy to a cell-scoped replace:
"Library policy requires at least 6 verified CSPC references. A reference
replacement with 5 would not satisfy it..." The fix adds a `(?<!weeks?\s)`
lookbehind and a `(?<![\d]-)` range guard. Regressions cover "Week 5 references"
and "Weeks 5-6 references"; a real "Add 5 references" still parses.

### 22.3 Provider compatibility (fixed, `00e92828`)

The direct Mistral provider rejects `thinking: { type: "disabled" }` with HTTP
422 `extra_forbidden`; `reasoning_effort: "none"` is accepted. The app sent
`thinking` whenever thinking was off, so structured calls failed with `[422]:
Upstream error: 422` and surfaced as `INVALID_PLAN`. The fix sends
`reasoning_effort: "none"` instead. This is a provider-compatibility change, not
a book-selection change.

### 22.4 Transport cooldowns are not generation failures

The relay returned HTTP 429 with `retry-after: 39`, `credentials_cooling: 5`,
`model_cooldown`; the app retried immediately and gave up, producing
`INVALID_PLAN` / "No output generated". Those runs are transport failures. The
app does not honor `Retry-After` for model cooldowns (not fixed; outside this
feature).

### 22.5 The positive path is not reliable

The same single-book Weeks 5-6 instruction produced an exclusive-guard false
positive, an exactness refusal, and a `CONSTRAINT_VIOLATION` no-op ("The selected
book ... is already present in the Weeks 5-6 references cell") across runs and
models. The earlier proven path succeeded when the cell state/model output
differed.

## 23. Flaw C matrix (details in `/tmp/opencode/retest-r12/MATRIX-RESULTS.md`)

| Case | Result |
|---|---|
| C1 multiple books, exclusive ON | honest refusal (third book unsupported); entity false positive fixed |
| C2 exclusive OFF, auto/full | honest capacity refusal (additional-reference view over limits) |
| C3 replace | false refusal fixed; remaining refusal honest (book unsupported for Week 5) |
| C4 remove | PASS — `prop_fd5b0a681db80cb5619cd8d1`, one `replace_text` on Weeks 5-6 |
| C5 multi-week | PASS via C9 (Weeks 5-9) |
| C6 bibliography mode | bibliography-only scope PASS (`prop_13df08f3eca5294090e58d16`); true `sourceMembership !== "weekly"` untested (single template) |
| C7 apply | PASS — applied C4 proposal, one modified cell, draft restored |
| C8 web + book | honest refusal; no unverified web citation inserted |
| C9 campus minimum, sibling | PASS for the weekly add (`prop_1faa6fc1dca86eeb896fc64f`); campus/recent gaps reported honestly |

The sibling-draft case required the guarded two-row archive toggle (main
archived, sibling active) and was reversed and verified afterwards. The apply
case wrote the draft, then restored the exact pre-test contents and `updatedAt`
(`2026-11-15T04:52:23.033Z`); contents match the baseline byte-for-byte.

## 24. What must not be claimed (updated)

- Do not claim the feature is complete, fully tested, or ready to merge.
- Do not claim the positive path is reliable. There are now two positive
  proposals (C4 remove, C6 bibliography-only, C9 sibling add) but they are
  single-book, single-row demonstrations; the same instructions also produced
  honest refusals and one no-op on other runs/models.
- Do not claim the suite is green.
- `total_limit_exceeded` is fixed at the code level with a deterministic
  regression, but it was **not** reproduced live on these fixtures. Do not claim
  it was observed end-to-end.
- Do not claim true bibliography mode (`sourceMembership !== "weekly"`) was
  tested; the clone has one template with `referencePurpose: "additional"`.
- Do not merge or push without an explicit instruction.

## 25. Final full-suite gate for session 7

Two full `npm test` runs were made after the session-7 commits:

| Run | Tests | Pass | Fail | Skip | Note |
|---|---|---|---|---|---|
| `full-final.log` | 1566 | 1520 | 39 | 7 | one new failure: `ai-reasoning-effort` still expected the old `thinking` field |
| `full-final2.log` | 1566 | 1521 | 38 | 7 | after `4559036c` aligned the test; **matches the known 38-failure baseline** |

The only delta between the two runs is the reasoning-effort test, now aligned
with the portable `reasoning_effort: "none"` signal. All known baseline failure
names are present (academic-term, syllabus-policies, program-standards-migration,
syllabus-deadline, fail-loud-contract, ai-update-generation-pipeline,
ai-coordinated-generation, ai-catalog-assisted-integration-replay,
ai-full-generation-performance, etc.). **No new failure remains from this
session's five code/test commits.**

`4559036c` is a test-only follow-up to `00e92828`; it is listed separately
because the provider-compatibility commit was already made when the full suite
exposed the stale expectation.

## 26. Follow-up — unified no-reasoning field (`41f1067e`)

The provider-compatibility fix in `00e92828` only covered `llm-call.js`. Eight
other structured call sites still sent the DeepSeek-only
`thinking: { type: "disabled" }` (most paired with `reasoning_effort: "low"`),
so they would hit the same Mistral 422 `extra_forbidden`:

- `templates/analysis/spot-classify.js`
- `templates/analysis/structure-classifier.js`
- `ai/guard/prompt-relevance.js`
- `syllabus/import/selections.js`
- `syllabus/import/mapper.js`
- `syllabus/services/course-outcome-suggestions.service.js`
- `sdg/semantic-mapping.js`
- `sdg/recommendations.js`

DeepSeek's Chat Completions API reference documents `reasoning_effort: "none"`
as disabling thinking mode, and Mistral accepts it. `41f1067e` replaces each
pair with `{ reasoning_effort: "none" }`. Removing only `thinking` would have
left `reasoning_effort: "low"`, which enables thinking.

Focused suites: 180 tests / 173 pass / 5 known-baseline failures. Full suite:
1566 tests / 1521 pass / 38 fail / 7 skip — identical to the known baseline
(zero new, zero baseline-only).

## 28. Refusal-message specificity — implemented (`a2a1a5b2`, `5e3e601c`)

Session 8 (2026-11-16, subagent-driven, model `mistral/deepseek-v4-1-flash-1017`).
The output-reliability plan's lever R1/R3 — refusal actionability — is now
implemented for the two refusal sites that the live matrix actually fires.

**`a2a1a5b2`** — the exclusive-books guard and the weekly-source exactness
check in `reference-postprocess.js` (and the section-level equivalents in
`section-reference-postprocess.js`) now name, in the 422 message: the
week/row (`describeRefusalRow`), the offending citation line (truncated),
the reason (unresolved identity / resolved but not in the instructor-selected
set), and up to three permitted selected titles. Guard predicates are
unchanged — same inputs still refuse with 422.

**`5e3e601c`** — the count-mismatch throw after `planWeeklyCitations` (the
path every live add-case run was hitting) now states the requested count, the
matched count, and the matched `renderedCitations`.

Live verification (clone DB, HTTP API only, nothing applied, no DB writes):

| Job | Backend | Terminal | Result |
|---|---|---|---|
| `0562b85f79043c100ba14258` | pre-fix | failed / GENERATION_FAILED | generic message, names nothing |
| `7c298926b52bba1e220c67eb` | pre-fix | failed / GENERATION_FAILED | generic message, names nothing |
| `e480ac821df94898eac49a64` | first fix only | failed / GENERATION_FAILED | still generic — fired the count-mismatch path, not yet covered |
| `d7bff543987ad291e0941899` | both fixes | failed / GENERATION_FAILED | "Weeks 5-6 (10 hrs: 4 Lec, 6 Lab) (row 4): 3 citations were requested but only 2 could be matched… The matched sources are …" |

Tests: new regression "a weekly count-mismatch refusal names the row, the
requested-versus-matched counts and the matched line" in
`ai-citation-selection-refusals.test.js`; two stale wording assertions in
`ai-topic-citation-contract.test.js` updated. Focused suites 117/117; full
suite 38 failures — identical to the known baseline.

## 29. Partial fulfillment with structured follow-up question (spec — proposal only, nothing implemented)

Problem: the pipeline is all-or-nothing. When an instructor requests N books
and the assessor supports only M < N, the whole edit is refused even though M
verified citations exist. The refusal is now specific (section 28) but the
instructor still gets nothing applied and must manually rephrase.

Design (user-directed, 2026-11-16): apply what is supported, then attach a
structured question about the remainder. Safe because proposals are never
auto-applied — the instructor reviews and applies explicitly.

Flow:

1. Assessment supports M of N requested books. Build the proposal with the M
   supported citations as today.
2. Attach to the proposal (not the job error) a structured follow-up:
   `{ question: "unsupported_selection", bookIds: [unsupported ids], reason: requested_addition_count_unmet }`.
3. The frontend renders the proposal with the question and fixed options:
   `exclude` (drop the unsupported book, keep the M), `move_to_additional`
   (cite it in suggested_additional_references instead — its policies
   re-checked at execution), and (Phase 2 only) `include_anyway`.
4. The instructor's answer enters as a NEW authorized request — it re-enters
   the full pipeline with all guards re-armed, including staleness checks
   against fresh `currentContents` (`baseUpdatedAt`).

Structured-question schema (fixed enum, never free text — prevents
frontend/backend drift):

```
ClarificationSchema = {
  kind: "unsupported_selection",
  bookIds: string[],            // requested but unsupported
  supportedBookIds: string[],   // already in the proposal
  options: ["exclude", "move_to_additional" /* , Phase 2: "include_anyway" */],
}
```

Risks and mitigations (why phased):

1. **Override loophole (Phase 2 risk).** `include_anyway` must trace to an
   explicit instructor answer recorded on the proposal
   (`instructorForced: true` metadata). The model can never set it; the guard
   rejects a forced citation whose proposal lacks the recorded answer.
2. **Destination-policy loop.** `move_to_additional` re-runs the destination
   cell's limits (15-book / 5-supplementary, campus minimum). If the move also
   fails policy, the question re-renders with the destination refusal —
   bounded to one re-ask, never a loop.
3. **Stale base.** The answer flow re-checks `baseUpdatedAt` before acting; a
   draft edited between question and answer fails the same staleness gate as
   any other proposal.
4. **Count-policy interaction.** A follow-up that adds the supported M must
   not trip campus-minimum or replacement policies on the remaining rows —
   the same week-label/exactness guards apply to the follow-up request.

Deferred by decision: whether `include_anyway` ships in Phase 2 at all — it
weakens the evidence-first principle and is only worth revisiting if
instructors actually ask for it.

**Phase 1 implemented** (2026-11-17, subagent-driven). Commits, oldest first:

| Commit | Unit |
|---|---|
| `a3d8ab26` | partial fulfillment: supported citations go into the proposal, remainder becomes a structured question |
| `d89850c3` | payload hygiene: unsupported lines are kept out of operation payloads |
| `cbe8dad2` | frontend: clarification card with the fixed `exclude` / `move_to_additional` actions |
| `292c8d11` | hydrate the question after a proposal reload (`GET` proposal path) |
| `f1288690` | English copy in the clarification card |
| `ce4c7155` | apply-path binding fix — the applied cell now equals the citation binding (section 31) |

## 30. N-run convergence gate — first measurement (5/5 identical)

Lever ME1 executed (session 8, subagent-driven). Five sequential runs of the
identical request — "Add the selected books to Weeks 5-6 of the Learning
Plan.", the same three selected books, exclusive, segment mode, same draft —
on the post-`5e3e601c` backend:

Verdict tuple per run: (status, reasonCode, grounding_gap reason, matched-book
set). **Result: 5/5 identical** — 5× failed / GENERATION_FAILED /
`requested_addition_count_unmet`, with the same two books supported every run
(Routing & Switching; Cisco Packet Tracer Implementation) and **byte-identical
662-char refusal messages**. Terminal JSONs:
`/tmp/opencode/retest-r12/gate-run-{1..5}-<jobId>.json`. Job IDs:
`5206f413d46e1db9856dcf0d`, `26e12370161325ba4d1e538e`,
`74474183db43c9e5a4303821`, `bd25432b626237c689500df5`,
`bcdb33ed10c6a57f71132607`. No proposal produced, nothing applied, no DB
writes, zero transport retries.

Non-verdict variance (noted, does not affect convergence): the `citation_plan`
event's counters moved slightly — evidence pairs 5/4/5/5/5, assessment calls
5/5/6/6/6. Retrieval volume is not literally deterministic; the verdict is.

Scope of the claim: exactly "5/5 identical terminal verdicts on this one
request, on this draft, on the refusal path." It does not cover other
instructions, other book sets, drafts, a request that succeeds, or the
bibliography mode. A stronger claim needs several distinct requests —
including at least one success-path case — and larger N.

## 27. Output-reliability plan (status: levers implemented; see §32/§33)

Scope decision (user, 2026-11-16): "reliable" means the generation pipeline
produces the same verdict for the same input. Transport/rate-limit resilience
is explicitly out of scope. This section records the levers; the code levers
are now implemented — ME1 measured (§30), R1/R3 implemented (§28/§29), M1
implemented (`f79438cb`, §32), and M2 implemented (`ee3b8cf6`, §33). **All
levers are now implemented EXCEPT true bibliography mode** (lever 5), which is
blocked on template configuration (only one template on this clone, with
`referencePurpose: "additional"`) and is a user decision. This does not mean
the feature or the plan is "complete" — see §24.

### What the evidence already establishes

- Within-model generation is deterministic: Flaw B measured 15 extraction and
  12 routing calls with zero variance on one model.
- The C1 add-case "variance" decomposes chronologically: runs 1 and 3 were the
  pre-fix entity false positive (`d8ca9f19`); post-fix runs 4-5 converge on the
  same honest refusal (Cisco data center unsupported for Weeks 5-6,
  `requested_addition_count_unmet`). No residual within-model verdict variance
  was observed after the two fixes.
- The two proven output defects (entity variant, week-label count) are fixed
  with deterministic regressions.

### In-scope levers (ranked)

1. **Refusal actionability (R1/R3).** The refusal is the output, and after the
   fixes it is stable — but generic. The exactness guard already computes the
   per-line resolution and logs it (`reference-postprocess.js:729`) while the
   instructor-facing message names neither the week, the dropped book, nor the
   reason. Promote a bounded version of that detail (week, offending line,
   reason, selected titles) into the refusal message, and populate the
   existing `requiresClarification`/`clarificationPrompt` job fields for
   refusal guards so the frontend can render the next step.
2. **Cross-model intent drift (M1).** The same add instruction parsed as
   `countMode: null` on one model and `countMode: add` on another (within-model
   stable, across-model not). Deterministic post-parse check: when the
   instruction's verb is unambiguous but `citationRequest` disagrees, feed it
   back once through the planner's existing repair loop instead of proceeding
   to a downstream refusal.
3. **Model-change canary (M2).** Record the serving model in job events and
   run the citation contract fixtures as a live canary after any `ai_config`
   change, so interpretation drift is caught before an instructor hits it.
4. **N-run convergence gate (ME1).** Formalize the repeat-run harness: the
   same request × N runs on the same model must produce the identical
   terminal verdict (same verdict class and refusal reason, or the same
   proposal). This is what converts "not demonstrated reliable" into a
   measured first-attempt rate. Post-fix C1 runs 4-5 are two data points of
   that convergence; N ≥ 5 would demonstrate it.
5. **Untested mode.** True bibliography mode (`sourceMembership !== "weekly"`)
   remains untested on the clone (one template, `referencePurpose:
   "additional"`); a reliability claim for the feature needs it exercised.

### Recorded but out of scope (transport error handling)

For the record, because the evidence is otherwise lost: the relay's model
cooldown (HTTP 429, `retry-after: 39`) surfaces through the SDK as a generic
"No output generated" error whose message suffix ("cooling down") matches
neither transient pattern in `ai/llm/retry.js`, so it takes the non-busy
ladder (2 retries, 0.5s/1s — all inside the 39s window) and the planner's
catch-all then relabels it `INVALID_PLAN` ("The edit plan could not be
validated"), while `jobStore.js`'s `retryable`/`resetAt` fields are never
populated by anything. Three of the four C4 remove failures were exactly this
chain. It is a real error-handling defect but a rate-limit concern, not output
reliability; deferred by decision, not forgotten. Likewise deferred: treating
"already satisfied" requests as zero-change successes (R2) and job-level
auto-retry after cooldown (T4) — both change API semantics.

## 31. Phase 1 apply-path bug — measured, fixed (`ce4c7155`)

### 31.1 What the instructor saw

Accepting the partial proposal from the real UI raised a 409 modal, verbatim:

> Citation selection is stale or incomplete (selected citation cell differs
> from its binding). Accept the matching topics, citations and bibliography
> together, or regenerate the suggestion. Your saved content has not changed.

The proposal was internally consistent — mapping and operation payload both
recorded the 2-citation cell (hash `a3f0700d…`) — so this was not a malformed
proposal. It was an apply-time divergence between what the payload does and
what the binding describes.

### 31.2 Diagnosis (measured, not assumed)

The document operation that carries a weekly citation edit is `insert_text`,
and `insert_text` **appends**. Applied to a cell that already held the same
lines, the result was `old + "\n\n" + payload` — 4 lines where the mapping
recorded 2, hash `5379a2fd…` — so the post-apply staleness/hash re-check
correctly refused with the 409 above. The draft already held the two supported
citations; the partial path never reconciled the payload against the prior cell
content.

Second defect found during live verification, not by reading the code: the
first fix attempt used a deny-list (`requested` minus `supported`). It missed
the unsupported line whenever the model rendered that line differently from the
text the instructor asked for — the deny-list never matched it, so the line
survived into the payload. Corrected to an **allow-list**: keep only lines the
planner actually supported.

### 31.3 The fix (`ce4c7155`)

`stripUnsupportedOperationLines` in
`backend/src/modules/ai/generation/reference-postprocess.js`:

- keeps only citation lines that are in the **supported** set **and** not
  already present in the prior cell;
- when nothing remains, **removes the operation** from both `changes.values`
  and `authorization.operations` rather than blanking its payload. An empty
  `insert_text` is rejected; an empty operation list simply leaves the cell
  untouched and keeps the two lists the same length.

Guard arithmetic is unchanged: M=0 still refuses, M=N behaves exactly as
before, and every other guard (exclusivity, count exactness, campus minimum,
capacity) is untouched.

### 31.4 Verification (real browser, Playwright)

| Step | Observation |
|---|---|
| job | `10b08e9f28e43004148a9644` — terminal `done` |
| proposal | `prop_b564c420d8ea399e6d53657d` accepted, **HTTP 200** (pre-fix the same path returned 409) |
| UI | no 409 modal during a 20 s post-apply DOM watch |
| cell | confirmed 2 citations, no duplicated lines, no data-center book |

Artifacts in `/tmp/opencode/retest-r12/`: `bug-apply-modal.png` (pre-fix),
`bug-apply-fixed.png` (post-fix apply), `bug-apply-cell.png` (resulting cell).

Tests: 19/19 focused (partial-fulfillment + citation suites), 131/131 citation
suites, full suite **38 failures — identical to the pinned baseline**
(`final2-failures.txt`).

Restore verified after the apply: `updatedAt` back to
`2026-11-15T04:52:23.033Z`, cell = 2 lines, no duplicates, no data-center book.

### 31.5 What remains untested

- The "append a genuinely **new** line" path (M supported lines that are *not*
  already in the cell) is unit-tested only. It was not exercised in a real
  browser during this verification; the live case only covered the
  dedupe-to-nothing branch.
- One accepted proposal is one data point. This does not make the apply path
  reliable; it removes a measured defect from the observed path.

### 31.6 Bibliography mode (`sourceMembership !== "weekly"`) — still untested, and unreachable on this clone

Attempted 2026-11-17 (session 9, subagent-driven). One live generation was run;
no proposal was applied and no DB write was made.

**What drives the mode.** In `reference-postprocess.js` the mode is not read
from the draft, the instruction or the proposal — it is derived from the
template: `sourceMembership = allowsIndependentWeeklySources(structure) ?
"weekly" : "bibliography"`. `allowsIndependentWeeklySources`
(`backend/src/modules/templates/structure/semantic-mappings.js:188`) is true
only when **every** reference entry in the template is
`semantic.confirmed === true` **and** `referencePurpose === "additional"`.
`topic-citation-planner.js` receives the same value as
`planWeeklyCitations(..., { sourceMembership })`. So bibliography membership
requires a template whose references section is a plain bibliography — confirmed
role but *not* `referencePurpose: "additional"` — and the unit test
`template-reference-purpose.test.js` asserts exactly that for the legacy case.

**What the clone contains (SELECT-only).** One template,
`cmw3bfkv70003d7seat5iemp1` "CCS official test mappings" (active, v2). Its only
reference entry is `suggested_additional_references`, `role: references`,
`resourceContent: references`, `confirmed: true`,
`referencePurpose: "additional"`. Evaluated through the app's own module,
`allowsIndependentWeeklySources` returns **true**, i.e. this clone can only ever
produce `"weekly"`. Four syllabus drafts exist on the template
(`cmweqs6rl0002u9senxnps20m` active, `cmwhd5bsz0000nysekudhr3ec` archived,
`cmwh96yj60001emsefioq8yya`, `cmwh9364l0000emsevbuas6vs`), so the blocker is
**not** a missing draft — it is the template shape. Reaching true bibliography
mode would require a template/config write (drop or change the confirmed
`referencePurpose: "additional"` mapping and re-confirm), which this task
forbids.

**The one run that was made** (to record what the closest available subject
does):

| Field | Value |
|---|---|
| draft | `cmweqs6rl0002u9senxnps20m` (15 learning-plan rows, `updatedAt` 2026-11-15T04:52:23.033Z) |
| mode / keys | `segment`, `["suggested_additional_references"]`, exclusive, one selected book (`cmu1j0cma018b9g8k0cl0vf4b`, "Cisco data center fundamentals") |
| instruction | "Add the selected book to the Suggested Additional References." |
| job | `dd5da50cf49201aa109eba89` — terminal `done`, no `reasonCode`, ~20 s |
| proposal | `prop_ce59e48a9789359f61cb2f74`, status `PROPOSED`, contract 3, `requiresClarification: false`, 1 group, 0 validation errors |
| group shape | `targetSection: suggested_additional_references`, `operation: REFINE`, `authorization.mode: document_operations`, 1 `op_5397bb61-…` `insert_text` (canonical line for the data-center book, appended to the existing list) |
| events | `authorized` (scope fixed to `suggested_additional_references`) → `operation_ready` (1 operation validated) → `done` |
| bibliography membership exercised? | **No.** `metadata.referenceMapping` is empty — this path never called `planWeeklyCitations`, so no `sourceMembership` was recorded at all. The prior artifacts that do carry mappings (`polljob-phase1*`, `polljob-fresh-*`, `polljob-6f8579ae…`, `polljob-fc4c22f7…`) all record `"weekly"`; no artifact from any session records `"bibliography"`. |
| after the run | draft unchanged (`updatedAt` still 2026-11-15T04:52:23.033Z, 15 rows, additional-references cell still 1340 chars) |

**Conclusion.** True bibliography mode remains **not observed**, now with a
measured reason rather than an assumption: the single clone template is
structurally fixed to weekly membership, and a bibliography-targeted
instruction on that template is handled as a plain document operation on the
references cell instead of a citation-planned edit. A live test needs a second
template (plain confirmed references section, no `referencePurpose:
"additional"`) plus a draft on it; both are writes and out of scope here.

### 31.7 Success-path gate + instruction drift (`1a17cb7f`)

Measured 2026-11-17 (session 9). Five identical live generations against the
same draft, same instruction, same selected books; no proposal was applied and
no DB write was made.

**Result: 5/5 succeeded with the same structured clarification.** Every run
produced a proposal carrying the partial-fulfillment question, and the question
object was byte-identical across all five (compact-JSON SHA-256
`f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb`):

- `bookIds: ["cmu1j0cma018b9g8k0cl0vf4b"]` (the unsupported book),
- `supportedBookIds: ["cmu7buefd025n7q8k2gc8hutj", "cmua6pvec021hfu8kj5qnmfaw"]`,
- `reason: "requested_addition_count_unmet"`, `options: ["exclude", "move_to_additional"]`,
- `titles: {"cmu1j0cma018b9g8k0cl0vf4b": "Cisco data center fundamentals"}`, `lines: []`.

**Drift found (run 2 only): the operation instruction named the unsupported
book.** Metadata operation instruction byte lengths were 814, **345**, 814, 818,
814. Run 2's instruction, verbatim (345 bytes):

> Append the selected catalog book 'Cisco data center fundamentals' (BookId
> cmu1j0cma018b9g8k0cl0vf4b, CSPC_LIBRARY) as a new line in the References
> cell, rendered as a canonical citation. Retain the two existing citations
> (Routing & Switching; Cisco Packet Tracer Implementation) unchanged and in
> their current order. Do not add styling or marks.

Runs 1/3/5 (814 bytes) and run 4 (818 bytes, "catalog records") instead begin
"Append the three instructor-selected catalog books as new reference entries
after the existing two citations…" and list all three books — including the
unsupported one. So the drift is not unique to run 2; run 2 is only the run
where the instruction names *solely* the unsupported book.

Why it happened: the model writes each operation's `instruction` from the
instructor's request during planning, before any citation is verified. The
partial path rewrites the payload, the applied cell and the clarification, but
left the instruction as model prose.

Why it is a review defect, not an apply defect: the instruction is **not** an
apply input. `operation-run.js` sends the plan-time instruction to value
generation (which has already run by finalization), and apply executes
`changes.values`; the instruction is only review/persistence metadata
(`operation-executor.js:operationReviewMetadata`, `jobStore.js:publicView`).
The payload, the applied cell and the clarification were all correct in every
run, including run 2.

**Fix (`1a17cb7f`).** `rewritePartialOperationInstructions` in
`backend/src/modules/ai/generation/reference-postprocess.js` runs inside the
partial path after the unsupported lines are stripped and emptied operations
removed. It replaces every surviving operation's `instruction` (and the matching
`metadata.operations` entry the job/proposal persists) with a deterministic
template built only from `mapping.renderedCitations` minus lines the prior cell
already holds:

> Append exactly these citations to the references cell, one per line,
> preserving existing lines:
> \<supported citation line(s), one per line\>

When nothing is left to insert the instruction says so and names no citation.
No model call is added; the clarification question, the payload rewrite, the
guards (M=0 refusal, exactness, exclusivity, staleness/mapping hash) and the
full-match path are unchanged.

**Event drift (noted, not counted as failure).** Runs 1/3/4 emitted `repaired` +
`grounding_gap`; run 2 emitted `catalog_search` and no `repaired`/`grounding_gap`;
run 5 emitted two `catalog_search` + `repaired`. The terminal outcomes and the
clarification were identical, so this is recorded as observed variance in the
tool path, not a gate failure.

**Verification.** Focused suites 21/21 (`ai-citation-selection-refusals`),
94/94 (`ai-operation-references`, `ai-topic-citation-contract`); full suite
**38 failures — identical to the pinned baseline** (`final2-failures.txt`, zero
new). `npx eslint` clean on both touched files.

**What remains untested.** No live generation was run for this fix (by
instruction), so the rewritten instruction has not been observed in a real
proposal; the evidence is the unit test that drives `finalizeScopedCitationGroups`
with a document-operation group whose instruction names the unsupported book,
plus the helper-level empty-insert case. The 814/818-byte instruction shape
(naming all three books) is covered by the same rewrite but was not separately
captured from a live run.

### 31.8 Re-gate: the §31.7 fix was INERT in the live path (`7f89d419`)

Measured 2026-11-17 with a live re-gate of the exact §31.7 instruction. The
three runs (`b370c0e12ee759833b7f392e`, `321042f8cfa7ca6b3501fc1d`,
`cd00d3215e6bf4bff90abd3f`; JSON in `/tmp/opencode/retest-r12/regate-*.json`)
all succeeded and carried the byte-identical clarification, but the proposal's
persisted `metadata.operations[0].instruction` still held model prose naming
"Cisco data center fundamentals" / `cmu1j0cma018b9g8k0cl0vf4b`. The
deterministic template was never observed. **3/3 runs showed the fix had no
effect.**

**Root cause (confirmed).** `rewritePartialOperationInstructions` early-returns
on an empty `authorization.operations`. In the live partial path the payload's
only line is the refused book, so `stripUnsupportedOperationLines` empties
`changes.values`, reports the op as emptied, and the caller removes it from
`authorization.operations`. The rewrite at `reference-postprocess.js:1033` ran
*after* that filter, saw an empty list, and returned. Meanwhile
`metadata.operations`, snapshotted in `operation-run.js:405` from the
authorization *before* finalization, still held the op with the stale prose —
and that snapshot is what `jobStore.publicView` / the proposal persist. The
§31.7 unit test passed because it drove a group with a **populated**
`authorization.operations`, a shape the live path never produces; it asserted
on the authorization's copy, not the persisted metadata. The test lied about
coverage.

Secondary finding: `jobStore.publicView:108` rebuilds `metadata.operations`
from `authorization.operations` for document-operation groups when review
locations are missing, so once the authorization is rewritten correctly the
job view follows; a second test pins that path.

**Fix (`7f89d419`).**
1. Move `rewritePartialOperationInstructions` BEFORE the emptied-operation
   filter, so it rewrites the real op while it is still authorized.
2. Add `syncOperationReviewMetadata(group)` after the filter: rebuild
   `metadata.operations` from the live authorization (same ids, instruction,
   location, `dependsOn`), dropping any op the authorization no longer lists.
   Both persisted structures are now consistent, and an emptied op disappears
   from the review copy instead of leaving stale prose behind. The
   "No citation is added…" form is produced by the rewrite when the op still
   exists but has nothing to insert; when the op is emptied it is removed from
   both lists instead, so the instructor never sees model prose naming an
   unsupported book.
3. Defensive guard: the formatting-only short-circuit `every(operation =>
   ["format_text","set_list"].includes(...))` is vacuously true on an empty
   list, which would skip the whole partial path. It now requires a non-empty
   operation list. Other early returns in the block are documented: the
   `!Array.isArray(operations) || !operations.length` guard in the rewrite is
   retained for non-document groups (the rewrite is now called before removal,
   so live groups always have the op present); `stripUnsupportedOperationLines`
   only no-ops when `changes.values` is absent; the grouping/mapping `continue`
   paths are unrelated to metadata rewriting.

**Tests (LIVE shape).** `ai-citation-selection-refusals.test.js` now builds the
planning-time `metadata.operations` snapshot (with `location`) in
`runWeeklyOperations` and adds:
- `a partial operation instruction is rebuilt from the supported citations only`
  (populated authorization; asserts the **persisted** instruction equals the
  deterministic template, names no unsupported title/id, and keeps the location),
- `a partial operation whose only line was refused is removed from both
  persisted lists` (LIVE shape: empty authorization + empty payload + stale
  metadata snapshot; asserts both persisted lists are empty and no
  instruction names the unsupported book),
- `the job view rebuilds the persisted operations from the rewritten
  authorization` (the `jobStore.publicView` copy),
- helper-level coverage for the no-citation form and the re-sync.

**Gates.** Focused 117/117 (three suites); full suite **38 failures — byte
identical to `final2-failures.txt`, zero new**; `npx eslint` clean on both
touched files.

**LIVE re-verification (mandatory, 3/3).** Backend restarted with the fix
(`/tmp/opencode/retest-r12/backend-regate2.log`, :5000 healthz 200); auth
refreshed before each run; three identical generations (segment / learning_plan,
books cmua6pvec021hfu8kj5qnmfaw, cmu1j0cma018b9g8k0cl0vf4b,
cmu7buefd025n7q8k2gc8hutj, exclusive true) polled to `done`:

| # | jobId | status | auth ops | persisted ops | instruction | "data center"/bad id in instruction | clarification SHA | tuple |
|---|-------|--------|----------|---------------|-------------|-----------------------------------|-------------------|-------|
| 1 | bfa297759a921a4faa7c8302 | done | 0 | 0 | none (emptied op removed) | none | f423d4d4… | unchanged |
| 2 | 1ada43ecae37d71d0561586e | done | 0 | 0 | none (emptied op removed) | none | f423d4d4… | unchanged |
| 3 | 7f13a95dd57c8897fb7004e9 | done | 0 | 0 | none (emptied op removed) | none | f423d4d4… | unchanged |

Saved as `/tmp/opencode/retest-r12/regate2-<n>-<jobId>.json`. **PASS 3/3:**
status done; both persistent lists agree (the single insert op was emptied, so
it is removed from `authorization.operations` and `metadata.operations`
together); zero instructions name the unsupported title/id; clarification hash
`f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb` and the
unsupported/supported tuple are byte-identical to §31.7. Because these runs
always emptied the only operation, the deterministic template / no-citation
form itself was **not observed live** in this gate; the live proof is that the
stale prose is gone and the two persisted lists are consistent. The template
form is covered by the populated-shape unit test and the no-citation form by
the helper test.

No transport retries were needed. No proposal was applied or dismissed; the
PROPOSED artifact count after the three runs is **57** (6 APPLIED, 25 REJECTED),
DB SELECT-only. No merge/push and no config changes.

## 32. Directional intent validation (M1) — implemented (`f79438cb`)

Session 9 (2026-11-17). The output-reliability plan's last code lever
(§27 lever 2) is now implemented in
`backend/src/modules/ai/generation/operation-planner.js`
(`resolveOperationScopes`), closing the cross-model drift recorded in §21/23:
the same "Add the selected books to Weeks 5-6" instruction parsed as
`countMode: null` on one model and `countMode: "add"` on another — stable
within a model, not across models. M1 catches a DIRECTIONAL misinterpretation
before it routes the request into the wrong citation-policy path.

### Schema value set and directional mapping

`shared/schemas/topic-citation.schema.ts` declares (verbatim):

```
countMode: z.enum(["add", "replace"]).nullable(),
```

So the exact countMode values are `"add"`, `"replace"`, and `null`. The
mapping implemented:

- Instruction add-direction verbs: add, insert, include, dagdag, idagdag,
  isama, magdagdag.
- Instruction remove-direction verbs: remove, delete, drop, tanggalin,
  alisin, tanggal, burahin. (Filipino verbs are included because the app's
  users are Filipino instructors.)
- CountMode add-direction set: `"add"`. CountMode remove-direction set:
  `"remove"`, `"delete"`, `"drop"`, `tanggalin`, `alisin`, `tanggal`,
  `burahin` (defensive — a value the model may emit before the enum rejects
  it). `"replace"`, `null`, and absent are deliberately NEUTRAL.
- FLAG only an OPPOSITE-direction disagreement: add verb + remove-direction
  countMode, or remove verb + add-direction countMode.
- Do NOT flag: add + `replace`/`null`, or remove + `replace`/`null`, or a
  countMode matching the instruction's direction, or an instruction with no
  verb or with both directions.

**Why directional, not equality.** An equality check ("countMode must equal
the instruction verb's direction") would flag the legitimate C1 shape: adding
missing books to a cell is a valid replace-shaped plan (`countMode:
"replace"` or `null`), and rewriting a cell without a removed book is equally
legitimate for a remove instruction. Both are NOT flags here. An equality
check would therefore create NEW false refusals on the known-good path — the
exact failure mode this design avoids. The check is deterministic string/enum
comparison on data already in scope; no new model calls.

### Integration and the attempt-1 rule

The check runs on the raw planner result inside the EXISTING feedback loop
(attempt 0 → feedback → attempt 1, used for ambiguous/unsupported outcomes).
On attempt 0 with a flag, the `feedback` object is set with a requirement that
names the instruction's direction verb against the parsed `countMode` and
asks the model to recheck its interpretation; the loop `continue`s (one
re-ask). On attempt 1 with a flag still present, the model's interpretation
is ACCEPTED — a non-schema remove-direction value is neutralized to `null`
solely so schema parsing succeeds — and a `console.warn` records the
persistent disagreement for offline diagnosis. M1 NEVER refuses on its own:
downstream guards still apply, and there is no infinite loop.

### Tests and gates

New file `backend/tests/ai-intent-validation.test.js`:

1. "an English add instruction against a remove-direction countMode re-asks
   once, names the disagreement, then accepts"
2. "a Filipino add instruction against a remove-direction countMode re-asks
   once" (`Idagdag ang mga napiling libro sa Weeks 5-6`)
3. "a persistent direction disagreement on attempt 1 is accepted with a
   warning and no throw"
4. "an add instruction with a replace-shaped countMode is accepted with no
   re-ask (C1 false-positive guard)"
5. "an add instruction with a null/absent countMode is accepted with no
   re-ask"
6. "a remove instruction against an add-direction countMode re-asks once"
7. "a no-verb instruction skips the check entirely"
8. "an instruction naming both directions is ambiguous and skips the check"

Focused gate (new file + `ai-citation-selection-refusals.test.js` +
`ai-operation-references.test.js` + `ai-topic-citation-contract.test.js`):
**125/125, zero failures**. Full suite: **38 failures — byte-identical to
`final2-failures.txt`, zero new**. `npx eslint` clean on both touched files.

### Live verification (no false positives on the known-good path)

Backend restarted with the fix (`/tmp/opencode/retest-r12/backend-m1.log`,
:5000 healthz 200); auth refreshed before each run (script copied to repo
root as `.refresh-login.mjs`, run, deleted; curl used `-H "Cookie: …"`).
Three segment / `learning_plan` generations, books
`cmua6pvec021hfu8kj5qnmfaw,cmu1j0cma018b9g8k0cl0vf4b,cmu7buefd025n7q8k2gc8hutj`,
exclusive true, polled to `done`:

| # | instruction | jobId | status | unsupported / supported tuple | clarification SHA | intent warnings |
|---|-------------|-------|--------|-------------------------------|-------------------|-----------------|
| 1 | English | aaf467bc7727b6f35a29adc3 | done | `[cmu1j0cma018b9g8k0cl0vf4b]` / `[cmu7buefd025n7q8k2gc8hutj, cmua6pvec021hfu8kj5qnmfaw]` | f423d4d4… | 0 |
| 2 | English | 5672afd4166efaed3e647674 | done | identical | f423d4d4… | 0 |
| 3 | Filipino (`Idagdag ang mga napiling libro sa Weeks 5-6 ng Learning Plan.`) | 6bde0da8db982cdae5acc196 | done | identical | f423d4d4… | 0 |

Saved as `/tmp/opencode/retest-r12/m1-<n>-<jobId>.json`. **PASS 3/3:**
status done; the supported/unsupported tuple is byte-identical to the §31
gates; clarification SHA
`f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb`; ZERO
`[ai/planner]` direction-disagreement warnings in the backend log. The
Filipino run proves the Filipino verb lexicon does not false-positive on the
known-good instruction. No transport retries. No proposal was applied or
dismissed; the PROPOSED artifact count remains **57**, DB SELECT-only, no
merge/push, no config/model changes. M1 is implemented and gated; it does not
by itself make the feature or the output-reliability plan "complete".

## 33. Model-change canary (M2) — implemented (`ee3b8cf6`)

Session 9 (2026-11-17). The last code lever of the output-reliability plan
(§27 lever 3) is implemented. Model changes are frequent (this session alone:
wb/deepseek relay → mistral/deepseek direct; interpretation drift was measured
across models in §21/§23/§32). M2 (a) makes every generation job self-describe
the model that served it, and (b) provides a scripted canary to run after any
`ai_config` change so drift is caught before instructors hit it.

### The model job event (where it lands, what it records, the no-key rule)

- `backend/src/shared/lib/llm-client.js` gains `describeModel(model)`. It
  derives `modelId`, `baseUrl` and `provider` from the resolved ai-sdk model
  object itself (`model.modelId`, `model.provider`, `model.config.url()`), so
  the description cannot drift from the endpoint/model the run actually uses.
  It returns ONLY those three fields — the API key is never read into the
  event, and no log or doc quotes it. (The same edit also fixed a pre-existing
  `preserve-caught-error` eslint finding in `getDatabaseConfiguredModel` by
  attaching the caught error as `cause`.)
- `backend/src/modules/ai/ai.service.js` emits exactly one
  `onEvent("model", ...)` at the very top of `runSyllabusSuggestion` — the
  single per-job choke point. Full mode, segment mode, the citation edit path,
  and every early-return path (schedule fit, linked update, no-change) pass
  through here before any model call, so the event lands on EVERY generation
  job. Recursive linked-update calls carry `followUp` and reuse the parent
  job's event stream, so they skip emission to avoid duplicates.
- Message format: `Model: <model id> via <baseUrl> (provider <provider>)`.
  Event type: `"model"` (the events array already carries free-form types:
  authorized, repaired, citation_plan, clarification, etc.). `provider` is the
  ai-sdk provider factory id (`openai.chat` for the compatible host), not the
  admin dropdown label. The event is truncated to 300 chars by `jobStore`,
  which is ample for the format. Read from the same effective config the run
  uses: `admin/ai-config.service.syncEnvFromDb()` seeds `process.env` from the
  DB `ai_config` row at server load, and `getVercelModel()` (called both here
  and inside `generateOnce`) reads those same values.
- Unit test `backend/tests/ai-model-event.test.js` (2 tests): verifies the
  `describeModel` output and that a generation job emits exactly one `model`
  event with the expected message and no API key.

### The canary script — exact usage

`backend/scripts/ai-model-canary.js` (repo-local fixture
`backend/scripts/ai-canary-fixtures/citation-canary-base.json`). It only
submits `POST /api/v1/ai/generate-syllabus` and polls
`GET /api/v1/ai/generate-syllabus/:jobId`. It NEVER applies or dismisses a
proposal and NEVER writes to the database. Transport errors (network throw,
429, 5xx) get exactly ONE retry, counted and printed separately.

Exact command used for the live verification (cookie refreshed per run — copy
`/tmp/opencode/retest-r12/refresh-login.mjs` to repo root as
`.refresh-login.mjs`, run `node .refresh-login.mjs`, delete the copy, wait 3s;
NEVER curl `-b`, always `-H "Cookie: $(cat /tmp/opencode/retest-r12/cookies.txt)"`):

```
cd backend && node scripts/ai-model-canary.js \
  --cookie "$(cat /tmp/opencode/retest-r12/cookies.txt)" \
  --case add-3-en --output-dir /tmp/opencode/retest-r12
```

Other forms: `CANARY_COOKIE="<cookie string>" node backend/scripts/ai-model-canary.js`
(default: both non-optional cases), `--cookie-file <path>`, `--include-remove`
(adds the remove case), `--case <id>` (repeatable), `--api <url>`, `--help`.
The script does not depend on any `/tmp` artifact for repo use: the cookie is
an argument/env, and the baseline fixture is checked into the repo. It prints
per case: jobId, status, reasonCode, supported set, clarification SHA-256, the
model event, transport retries, and whether the SHA matches the known-good
value. It never prints an API key.

### Canary PROCEDURE after any `ai_config` change

1. Refresh the session cookie (copy `refresh-login.mjs` to repo root as
   `.refresh-login.mjs`, run it, delete the copy, wait 3s). Read the live config
   first with a DB SELECT (`provider, model, baseUrl` — NEVER select/log the key).
2. Restart the backend so `syncEnvFromDb()` picks up the new config, confirm
   `:5000/api/v1/book-lookup/healthz` = 200.
3. Run the canary script (command above). It submits the 3-book English add and
   the Filipino add by default (optional remove with `--include-remove`).
4. Compare each case's printed clarification SHA-256 and supported/unsupported
   tuple against the recorded known-good values: SHA
   `f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb`, and
   the §30-§32 tuple — supported
   `[cmu7buefd025n7q8k2gc8hutj, cmua6pvec021hfu8kj5qnmfaw]`, unsupported
   `[cmu1j0cma018b9g8k0cl0vf4b]`, reason `requested_addition_count_unmet`.
   Also confirm the model event names the NEW config's model/baseUrl.
5. **Drift = investigate before instructors hit it.** A different SHA or tuple
   means interpretation changed under the new model — run §27 lever ME1
   repeat-run convergence and the §32 intent checks before accepting the
   config change. The canary is a detector, not a fix.

### Live verification (2026-11-17, post-`ee3b8cf6` backend)

Backend restarted with the event code (`/tmp/opencode/retest-r12/backend-m2.log`,
:5000 healthz 200). `ai_config` at run time (SELECT, no key):
`provider=deepseek`, `model=deepseek-v4-1-flash-1017`,
`baseUrl=https://api.mistral.ai/v1`. One canonical live case via the canary
script: instruction "Add the selected books to Weeks 5-6 of the Learning Plan.",
books `cmua6pvec021hfu8kj5qnmfaw,cmu1j0cma018b9g8k0cl0vf4b,cmu7buefd025n7q8k2gc8hutj`,
exclusive true, segment mode, key `learning_plan`, draft
`cmweqs6rl0002u9senxnps20m`.

| case | jobId | status | model event present | supported set / SHA unchanged | transport retries |
|---|---|---|---|---|---|
| add-3-en | `59817b982c706a62d012df2c` | done | yes (1 event) | yes / yes (`f423d4d4…`) | 0 |

Verbatim model event from the live run:

```
Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)
```

PASS: status done; the `model` event names the current config; the
supported/unsupported tuple is byte-identical to §30-§32; clarification SHA
`f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb`; zero new
warnings in the backend log (excluding TTFB lines). Terminal JSON saved as
`/tmp/opencode/retest-r12/m2-59817b982c706a62d012df2c.json`. Focused gate:
**49/49, zero failures** (new file + `ai-operation-references` +
`ai-job-deadline` + `ai-citation-selection-refusals` + `ai-intent-validation`).
Full suite: **1592 tests, 38 failures — byte-identical failure set to the M1
baseline, zero new** (`npx eslint` clean on all touched files). Generation
itself persists a proposal, so the canary submission created one PROPOSED
artifact; no proposal was explicitly applied or dismissed, and the measured
PROPOSED total after this run is **61** (57 at M1 + subsequent session runs +
1 from this canary). DB interaction was SELECT-only apart from the normal
generation pipeline's own proposal persistence; no merge/push, no config/model
changes. M2 is implemented and gated; it does not by itself make the feature or
the output-reliability plan "complete".

## 34. Selected-source-assessment panel removed — end-to-end (2026-11-17)

Session 10 (2026-11-17). The "Selected source assessment" collapsible panel
was removed end-to-end by user request: users found the verdict strings
("No weekly assessment recorded", "refused", etc.) confusing because they
appeared in section review but conveyed no actionable information. The panel
was display-only; it had no functional consumer anywhere in the codebase.

### Honest correction on token consumption

An earlier session's notes implied the summary may have bloated LLM prompts.
**That is incorrect.** No prompt in the codebase ever contained `selectionSummary`
data. It was serialized into the durable proposal JSON at proposal-creation
time and rendered in the review UI — nothing more. It consumed only DB storage
and network payload (~2 KB/job in a real sample, across all 61 PROPOSED
artifacts at time of removal).

### What was removed

**Backend:**

- `backend/src/modules/ai/references/selection-outcomes.js` — all display
  summary helpers deleted: `buildSelectionSnapshot`, `enrichSelectionSummary`,
  `collectBookUses`, `MAX_USES_PER_BOOK`. The module **was not deleted** because
  `selectionScopeApplicable` (the injection / guard gate used at
  `ai.service.js:1076`) is still a live caller. The module now exports only
  `selectionScopeApplicable`.

- `backend/src/modules/ai/ai.service.js` — three `selectionSummary:` parameters
  removed from `persistFreshGenerationProposal` calls (chunked, single-call,
  and fallback paths). The authorized-update summary block (attach to
  `proposedGroups`) removed. The intent-edge summary block (enrich + attach to
  `reviewable` groups) removed. The `buildSelectionSnapshot` require,
  `selectionContext` fields beyond `{ applies }`, and the `selectionSummary`
  factory function removed. The **injection gate** (`selectionContext.applies`)
  was preserved intact; it remains the guard that prevents selected books from
  being injected into formatting-only or non-citation-scope requests.

- `backend/src/modules/ai/generation/fresh-generation-proposal.js` — the
  `enrichSelectionSummary` import removed; `selectionSummary` parameter removed;
  conditional spread at group-metadata removed; the `enrichedSummary` / `finalized`
  block collapsed to a simple index-renumber map.

**Backend tests:**

- `backend/tests/ai-selection-outcomes.test.js` — 10 tests for the removed
  helpers deleted; 2 tests for `selectionScopeApplicable` retained.

- `backend/tests/ai-update-generation-pipeline.test.js` — renamed and replaced
  the "inert-selection summary" test with one that asserts `selectionSummary`
  is `undefined` on the proposal (absence is the new contract).

- `backend/tests/ai-topic-citation-contract.test.js` — removed `selectionSummary`
  argument to `persistFreshGenerationProposal`; replaced three summary-positive
  assertions with a single negative assertion (`selectionSummary === undefined`).

**Frontend:**

- `frontend/src/modules/syllabus/components/editor/section-ai-diff.tsx` —
  `selectionOutcomeLabel()` helper deleted; `SelectionSummary` import removed;
  `selectionSummary` prop removed from `SectionAiDiffProps`; `selectionSummaryPanel`
  JSX block (12 lines) deleted; three render spots removed.

- `frontend/src/modules/syllabus/types/syllabus-section.ts` — `SelectionSummary`
  type definition removed; `selectionSummary?` field removed from `SectionAiBindings`.

- `frontend/src/modules/syllabus/components/editor/loop-section-editor.tsx` —
  `selectionSummary={sectionAi.selectionSummary}` prop removed.

- `frontend/src/modules/syllabus/components/editor/variable-section-editor.tsx`
  — `selectionSummary={sectionAi.selectionSummary}` prop removed.

- `frontend/src/modules/syllabus/components/draft/draft-section-helpers.ts` —
  `selectionSummary: groups[0]?.metadata?.selectionSummary` line removed.

**Frontend tests:**

- `frontend/test/ai-schedule-review.test.tsx` — removed the test asserting
  "Selected source assessment" renders.

- `frontend/test/section-ai-diff-suitable-readings.test.tsx` — removed the
  second test (scalar reference section panel). First test (suggested readings)
  kept and still passes.

### What was kept (must not be claimed removed)

- `selectionScopeApplicable` and its 2 tests — the guard keeping selection
  inert on formatting-only and non-citation-scope requests.
- The planner's `assessmentRun.selectionDecisions` — drives support verdicts
  and the exclusive/exactness guards.
- `finalizeScopedCitationGroups` — the exclusive boundary validation at every
  finalized proposal.
- The clarification card (`ClarificationCard`, `unsupported_selection` question)
  — separate mechanism, verified intact (Live verification below).
- The model event (M2), the canary script, all gates.

### Gates

Focused suites: `ai-selection-outcomes` (2), `ai-citation-selection-refusals`,
`ai-operation-references`, `ai-topic-citation-contract`, `ai-intent-validation`,
`ai-update-generation-pipeline` — **151/153, 2 known pre-existing failures**
(PIPE tests 129 and 134 in `final2-failures.txt`). Zero new failures.

Full backend suite: **1582 tests, 38 failures — byte-identical failure set to
the M2 baseline** (10 tests fewer: 10 summary helpers removed from
`ai-selection-outcomes.test.js`). Zero new failures.

`npx eslint` clean on all 6 backend touched files and all 7 frontend touched
files. Frontend `tsc --noEmit` clean. Frontend `vitest run` — 1 pre-existing
failure in `topic-sdgs.test.tsx` (unrelated; confirmed same failure at baseline
HEAD via stash test). The clarification-card test still passes.

### Live verification (2026-11-17, post-removal backend)

Backend restarted (`/tmp/opencode/retest-r12/backend-selrem.log`, :5000 healthz
200). Cookies refreshed via Playwright login. One canonical live case:
instruction "Add the selected books to Weeks 5-6 of the Learning Plan.",
books `cmua6pvec021hfu8kj5qnmfaw,cmu1j0cma018b9g8k0cl0vf4b,cmu7buefd025n7q8k2gc8hutj`,
exclusive true, segment mode, key `learning_plan`.

| case | jobId | status | `selectionSummary` occurrences | model event (M2) | SHA match | clarification attached | transport retries |
|---|---|---|---|---|---|---|---|
| selrem-1 | `afbfeef6118460af6d67aded` | done | **0** | yes | **yes** (`f423d4d4…`) | yes (`unsupported_selection`) | 0 |

Clarification SHA `f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb`
(byte-identical to §30–§33); tuple supported `[cmu7buefd025n7q8k2gc8hutj,
cmua6pvec021hfu8kj5qnmfaw]`, unsupported `[cmu1j0cma018b9g8k0cl0vf4b]`.
Terminal JSON saved as `/tmp/opencode/retest-r12/selrem-1-afbfeef6118460af6d67aded.json`.
Zero occurrences of `"selectionSummary"` or `"Selected source assessment"` in
the 74 673-byte payload (node string search).

Note: session cookie expired during polling (TTL issue; not a transport error).
Cookies were re-refreshed and polling resumed; counted as 0 transport retries.

### Browser verification (Playwright)

Syllabus editor:
`http://localhost:3000/instructors/syllabi-list/cmweqs6rl0002u9senxnps20m?mode=edit`.
SAM opened, "Review sections" clicked to open Learning Plan review.

DOM check via `page.evaluate`:
- `innerHTML.includes("Selected source assessment")` → **false**
- `innerText.includes("No weekly assessment recorded")` → **false**
- "Not all selected books could be included" text present → **true**
- "Don't include" button present → **true**
- "Move to Suggested Additional References" button present → **true**

Screenshot: `/tmp/opencode/retest-r12/selrem-ui.png`.
**PASS:** panel gone, clarification card renders with both action buttons.

### Commits

| hash | scope | message |
|---|---|---|
| `4df40f3e` | backend | refactor(ai): stop persisting the selection assessment summary |
| `e8aa6b45` | frontend | refactor(ui): remove the selected-source-assessment panel |
| (docs commit) | docs | docs: remove selected-source-assessment — §34 |

### PROPOSED count

62 (was 61 at end of M2 session + 1 from selrem-1 live verification).
DB interaction otherwise SELECT-only; no applies/dismissals.
No merge/push; no config/model changes.

---

# Section 36 — Untested live generation scenarios on the new template (2026-11-17)

Measurement-only pass over the placement/scenario probes that had never been
exercised live on the current template format. Branch `feature/user-book-selection`,
HEAD `2ab45e32`. Backend :5000 (live, started 04:18, log
`/tmp/opencode/retest-r12/backend-selrem.log`), frontend :3000, DB
`syllabus_catalog_prod_clone_20261103` (guarded, SELECT-only). Nothing applied or
dismissed; no code, config, or model changes. Generation model (M2 event on every
run): `deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)`.

## Draft-state assessment (Step 0, SELECT-only)

- Draft `cmweqs6rl0002u9senxnps20m`, `updatedAt 2026-11-15T04:52:23.033Z`,
  15 `learning_plan` rows. Rows already carrying citations: 0 (W1), 1 (W2-3),
  3 (W5-6), 4 (W7), 6 (W9), 8 (W11-12), 9 (W13), 10 (W14-15), 11 (W16), 12 (W17).
  Weeks 5-6 = row 3 (`_rowId 7f4741a1-…`), two citations: Almaweri *Routing &
  Switching* 2026 (`cmu7buefd025n7q8k2gc8hutj`) + Jena *Cisco Packet Tracer* 2023
  (`cmua6pvec021hfu8kj5qnmfaw`).
- `suggested_additional_references` = 8 lines. Catalog = 29,870 books.
- Off-topic pick for P4: *2021 Lippincott pocket guide for nurses*
  (`cmvy7uxbk015ihk8kuopsdkje`, CSPC_LIBRARY, 2021). Missing-year pick for C2r:
  *Assessment in learning 1* (`cmvo95hvu00z3r38k9nr0muzl`, `publishYear = NULL`,
  CSPC_LIBRARY). All scenarios runnable on this baseline; none blocked.

## Scenario-results table

| Scenario | Runnable? | jobId | Status / reasonCode | Verbatim outcome (key events / messages) | Verdict |
|---|---|---|---|---|---|
| **P4** weak-book honesty refusal | yes | `170fd594cfd7a44dfa04ee5b` | `done`, proposal `PROPOSED` (`prop_0c61920bcd62237c55f91bce`) | `citation_plan`: "1 complete, 0 partial, 0 without support, 0 uncovered component(s). Searches: 0 campus, 0 backup; 2 evidence pair(s)." `partial_fulfillment`: "Weeks 5-6 (10 hrs: 4 Lec, 6 Lab) (row 4): 3 citations were requested and 2 were matched to supported evidence. The supported citations are proposed; the remaining 1 selected book is carried as a question." `clarification`: "1 selected book could not be supported by the evidence review and is carried as a question on the proposal. The supported citations are proposed as normal." Clarification card: `kind=unsupported_selection`, `bookIds=[cmvy7uxbk015ihk8kuopsdkje]`, `titles={"cmvy7uxbk015ihk8kuopsdkje":"2021 Lippincott pocket guide for nurses"}`, `reason=requested_addition_count_unmet`. | **expected-refusal** — weak book named + reason, no unselected additions |
| **C2r** missing-year wording | yes | `1611dcbf480679fe3ccd03c9` | `failed`, `reasonCode=CONSTRAINT_VIOLATION` | `citation_selection`: "1 instructor-selected book(s) were not used: 1 without a publication year in the catalog. No selected book could be used under this request." `error`: "The selected book cannot be added under the stated restriction. The only selected catalog record is \"Assessment in learning 1\" by Ramos, Rowel S. (BookId cmvo95hvu00z3r38k9nr0muzl), whose publication year is unknown, so it cannot be verified as published since 2020. Additionally, its subject (assessment in learning) does not match the Weeks 5-6 topic (Switch Configuration, VLANs, and Trunking). No substitution or unverified citation will be planned." | **expected-refusal** — correct missing-year wording; "published before 2019/2020" absent (verified) |
| **C1r** restyle live re-verify | yes | `21d16aeddfe6cec15008bc22` | `done`, proposal `PROPOSED` (`prop_4f7a193575449f11b1e89fa5`), no 422, `validationErrors=[]` | No refusal. Operation `REGENERATE` on `learning_plan`; only the Weeks 5-6 references cell changed, no other fields. `grounding_gap`: "Bibliography constraints need review: campus_minimum_unmet_or_unresolved. No unrelated sources were added to fill a quota." Backend log: "1 supported verdict(s) had a missing, trivial, or non-contained quote; downgraded to unsupported" + "1 supported verdict(s) re-anchored after one bounded re-quote". Cell diff below. | **BUG-1** — restyle kept 1 of 2 sources (see below) |
| **Full mode** + 3 books, exclusive | yes | `42dbc6cd4226132cee82d2ab` | `done`, proposal `PROPOSED` (`prop_cce496048696e43f6858bbaf`) | No capacity/campus-minimum refusal. Events: `repaired` — "Replaced a non-unique text anchor with a complete-cell replacement for the weekly references."; `operation_ready` — "1 operation(s) validated in Learning Plan."; `grounding_gap` — "Bibliography constraints need review: requested_addition_count_unmet. No unrelated sources were added to fill a quota."; `clarification` — "1 selected book could not be supported by the evidence review and is carried as a question on the proposal." Clarification `unsupported_selection` on `cmu1j0cma018b9g8k0cl0vf4b` (*Cisco data center fundamentals*). `result.mode` reported as `section` though the payload requested `full` (resolved section scope; full pipeline incl. repair + citation planning ran). | **expected-pass** — full proposal produced; third book honestly refused |
| **Filipino** instruction variant | yes | `a2e3edd36ec996ef6fa87781` | `done`, proposal `PROPOSED` (`prop_59b41e05b015f02522c9a6a0`) | Same shape as full-mode: `repaired`, `operation_ready`, `citation_plan` ("1 complete …"), `partial_fulfillment`, `clarification`, `done`. Clarification `unsupported_selection` on `cmu1j0cma018b9g8k0cl0vf4b`, SHA `f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb` (canonical, byte-identical to §30–§33/§35). | **expected-pass** — M1 path + tuple held on non-English instruction |

### Clarification SHAs / model event

- All 5 runs carry the M2 model event above.
- Full and Filipino clarification SHA = `f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb`;
  supported `[cmu7buefd025n7q8k2gc8hutj, cmua6pvec021hfu8kj5qnmfaw]`,
  unsupported `[cmu1j0cma018b9g8k0cl0vf4b]` — the canonical tuple holds
  end-to-end on a non-English instruction.
- P4 clarification SHA = `c133a23c63c8545189f1ecd881c6dac942a2099ac88bb33132eda4a588e827d5`
  (weak book, distinct by design). C1r produced no clarification.

## C1r cell diff (the one references cell that changed)

- Instruction: "Rewrite the citations in the Weeks 5-6 references cell in APA
  format, keeping the same sources." (segment mode, key `learning_plan`,
  `exclusiveBooks: true`, no `selectedBookIds`).
- **OLD** (Weeks 5-6, row 3):
  `Abdulraheem Hamoud Mohammed Almaweri, عبد الرحيم حمود محمد الماوري. 2026. Routing & Switching. Zenodo (CERN European Organization for Nuclear Research). https://doi.org/10.5281/zenodo.18320931.`
  **+**
  `Jena, S. R. 2023. Cisco Packet Tracer Implementation: Building and Configuring Networks. Zenodo (CERN European Organization for Nuclear Research). https://doi.org/10.5281/zenodo.8041398.`
- **NEW** (proposed): only the Jena / Packet Tracer line. The Almaweri
  *Routing & Switching* citation was dropped.
- No unselected additions (no Shin/enterprise citation appeared); no other row or
  field changed. `citationRequest` carried `requestedCount=null, countMode=null`.

## Blocked scenarios

None. All five scenarios were runnable on the existing populated baseline; no
draft population or writes were performed.

## NEW bugs found

**BUG-1 (C1r restyle drops one of the "same sources").** Requested an
identity-preserving APA restyle of the Weeks 5-6 references cell "keeping the
same sources." The generated proposal `prop_4f7a193575449f11b1e89fa5`
(job `21d16aeddfe6cec15008bc22`) removed the pre-existing Almaweri *Routing &
Switching* 2026 citation, retaining only Jena/Packet Tracer. Expected: both
sources retained, restyled. Actual: one source silently dropped. The backend log
attributes it to the citation reviewer downgrading one supported verdict
("missing, trivial, or non-contained quote; downgraded to unsupported"), followed
by a re-anchor of the other. The exclusivity/no-addition guard itself held (no
422, no unselected source, correct cell scoping), so this is a source-retention
failure, not a guard bypass. Evidence: terminal JSON
`/tmp/opencode/retest-r12/scen-c1r-21d16aeddfe6cec15008bc22.json` and the diff
above. Severity: medium (model-layer assessor judgment; the same class of
long-tail reviewer variance noted in §22.5/§24). Not fixed — reported only.

**Observation (not a new bug, OBS-1).** The `partial_fulfillment` event says
"3 citations were requested and 2 were matched" in P4 (1 selected book) and in
full/Filipino (3 selected books). `reference-postprocess.js:1120` builds that
count from `citations.length` — the regenerated cell's citation lines (2 kept +
1 added), not the number of selected books. Misleading wording, but pre-existing
and not a regression from this work; recorded for accuracy only.

## Backend log / transport / counts

- Backend log delta over all five runs (~10 KB) contained **no** errors, warnings,
  exceptions, crashes, or new event types; only known `[ai/references]`
  diagnostics ("dropped 1 outline topic(s) not anchored to the course subject:
  CARE WEEK", "re-anchored after one bounded re-quote", "downgraded to
  unsupported", and "missing, trivial, or non-contained quote").
- Transport retries: **0** across all five runs. Session refreshes: 0 (cookies
  refreshed before each POST and proactively during polling; no TTL expiry).
- Draft byte-identical before/after (`contents` 160,723 bytes,
  `updatedAt 2026-11-15T04:52:23.033Z` unchanged). DB SELECT-only throughout.
- **PROPOSED count: 67** at end (baseline 62). My four successful runs each
  created one PROPOSED proposal (verified in `syllabus_ai_update`); C2r failed
  and created none. No applies/dismissals.
- Terminal JSONs saved under `/tmp/opencode/retest-r12/scen-<name>-<jobId>.json`.
  Raw evidence notes: `/tmp/opencode/retest-r12/SCEN-NOTES.md`.

---

## 36. Untested-scenarios live run (2026-11-17)

Continuation of §36 above. The first agent captured P4, C2r and C1r; this pass
ran the two remaining scenarios (full mode + book selection, Filipino variant)
and documents all five together. Same branch `feature/user-book-selection`,
same draft `cmweqs6rl0002u9senxnps20m`. Backend :5000 live (`backend-selrem.log`),
cookies refreshed before each POST via the repo-root `.refresh-login.mjs` copy
(deleted after each run; `curl -H "Cookie: …"`, never `-b`). DB SELECT-only, no
code/config/model changes, and no proposal applied or dismissed.

### Results table (all five)

| Scenario | Runnable? | jobId | Status | Verbatim outcome / message | Verdict |
|---|---|---|---|---|---|
| **P4 weak-book** (off-topic 2021 Lippincott, segment `learning_plan`) | yes | `170fd594cfd7a44dfa04ee5b` | `done`, `PROPOSED` (`prop_0c61920bcd62237c55f91bce`) | `partial_fulfillment`: "Weeks 5-6 (10 hrs: 4 Lec, 6 Lab) (row 4): 3 citations were requested and 2 were matched to supported evidence. The supported citations are proposed; the remaining 1 selected book is carried as a question." `clarification`: "1 selected book could not be supported by the evidence review and is carried as a question on the proposal. The supported citations are proposed as normal." Clarification `unsupported_selection` on `cmvy7uxbk015ihk8kuopsdkje` (*2021 Lippincott pocket guide for nurses*), `reason=requested_addition_count_unmet`. | **expected-refusal** — honest exclusion via Phase 1; weak book named, no unselected additions |
| **C2r missing-year** (segment `learning_plan`) | yes | `1611dcbf480679fe3ccd03c9` | `failed`, `CONSTRAINT_VIOLATION` | Full `error`/`clarificationPrompt` quoted verbatim below. `citation_selection`: "1 instructor-selected book(s) were not used: 1 without a publication year in the catalog. No selected book could be used under this request." | **expected-refusal** — correct wording; no "published before 2019/2020" miswording |
| **C1r restyle** (segment `learning_plan`, no `selectedBookIds`) | yes | `21d16aeddfe6cec15008bc22` | `done`, `PROPOSED` (`prop_4f7a193575449f11b1e89fa5`), no 422, `validationErrors=[]` | No refusal. `grounding_gap` event and cell state quoted verbatim below. Only the Weeks 5-6 references cell changed; operation `REGENERATE` on `learning_plan`. | **BUG** — 8a187660 restyle fix works live (no 422) but the cell kept only 1 of 2 sources (source-retention bug, detail below) |
| **Full mode + selection** (3 books, exclusive, `mode=full`, no `--keys`) | yes | `77ddfdfcc65b843bb388ecfe` | `done`, `PROPOSED` (`prop_aae02de340e0d882d902652c`), `validationErrors=[]` | Events: `model`, `authorized` (target **suggested_additional_references**), `operation_ready` — "1 operation(s) validated in Suggested Additional References.", `done` — "Draft completed." No grounding_gap, citation_plan, partial_fulfillment or clarification. Suggestion appends exactly the canonical Koha line for *Cisco data center fundamentals*: "Maloo, Somit. 2023. Cisco data center fundamentals. Cisco Press. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=31984." `result.mode=section` despite `payload.mode=full`. | **expected-pass (route variance)** — full-mode payload produced a valid section-scoped proposal; see honesty note below |
| **Filipino segment** (`"Idagdag ang mga napiling libro sa Weeks 5-6 ng Learning Plan."`) | yes | `a85b2d260293480dc6514a42` | `done`, `PROPOSED` (`prop_15daad532c342dc4aea77a5a`), `validationErrors=[]` | Same event set as the English gate run: `authorized`, `operation_ready`, `grounding_gap` (requested_addition_count_unmet), `citation_reuse`, `citation_timing`, `citation_plan` ("1 complete, 0 partial, 0 without support, 0 uncovered component(s). Searches: 0 campus, 0 backup; 4 evidence pair(s). Assessment calls: 5/32; elapsed 4s/240s."), `partial_fulfillment` ("3 citations were requested and 2 were matched…"), `clarification`, `done`. Clarification SHA `f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb`; supported `[cmu7buefd025n7q8k2gc8hutj, cmua6pvec021hfu8kj5qnmfaw]`, unsupported `[cmu1j0cma018b9g8k0cl0vf4b]`. Weeks 5-6 row identical to the English `selrem-1` artifact (0 differing rows across 15). | **expected-pass** — tuple and clarification hold byte-identically on the Filipino instruction |

### C2r — full verbatim message (wording proof)

Source: `/tmp/opencode/retest-r12/scen-c2r-1611dcbf480679fe3ccd03c9.json`
(`error` and `clarificationPrompt` are byte-identical):

> The selected book cannot be added under the stated restriction. The only selected catalog record is "Assessment in learning 1" by Ramos, Rowel S. (BookId cmvo95hvu00z3r38k9nr0muzl), whose publication year is unknown, so it cannot be verified as published since 2020. Additionally, its subject (assessment in learning) does not match the Weeks 5-6 topic (Switch Configuration, VLANs, and Trunking). No substitution or unverified citation will be planned.

`citation_selection` event: "1 instructor-selected book(s) were not used: 1
without a publication year in the catalog. No selected book could be used under
this request." The old "published before the floor" miswording is absent. The
`failed` event message is the same string truncated to 2000 chars.

### C1r — grounding_gap event and cell state (verbatim)

Event from `/tmp/opencode/retest-r12/scen-c1r-21d16aeddfe6cec15008bc22.json`:

```json
{"at":"2026-11-17T02:34:41.588Z","type":"grounding_gap","message":"Bibliography constraints need review: campus_minimum_unmet_or_unresolved. No unrelated sources were added to fill a quota."}
```

Backend log lines for this job: "1 supported verdict(s) re-anchored after one
bounded re-quote; 0 stayed quote_unverified" and "1 supported verdict(s) had a
missing, trivial, or non-contained quote; downgraded to unsupported".

Weeks 5-6 references cell (row 3, `_rowId 7f4741a1-3deb-40c0-9b53-84c7c543a6d9`):

- **Before (draft):**
  `Abdulraheem Hamoud Mohammed Almaweri, عبد الرحيم حمود محمد الماوري. 2026. Routing & Switching. Zenodo (CERN European Organization for Nuclear Research). https://doi.org/10.5281/zenodo.18320931.`
  `Jena, S. R. 2023. Cisco Packet Tracer Implementation: Building and Configuring Networks. Zenodo (CERN European Organization for Nuclear Research). https://doi.org/10.5281/zenodo.8041398.`
- **Proposed (new):**
  `Jena, S. R. 2023. Cisco Packet Tracer Implementation: Building and Configuring Networks. Zenodo (CERN European Organization for Nuclear Research). https://doi.org/10.5281/zenodo.8041398.`

Only the Jena/Packet Tracer line remains; the Almaweri *Routing & Switching*
2026 citation was dropped. No unselected source added; no other row or field
changed. This is the restyle source-retention bug (BUG-1 below), not a 422 or a
guard bypass. The 8a187660 restyle fix itself works live: `status=done`,
`validationErrors=[]`, no 422.

### Full-mode outcome — honest description

Payload built by `submit-case.js --mode full` with three real catalog ids
(`cmua6pvec021hfu8kj5qnmfaw`, `cmu1j0cma018b9g8k0cl0vf4b`,
`cmu7buefd025n7q8k2gc8hutj`), `exclusiveBooks=true`, no `includeKeys` /
`contextSections` (58 453-byte payload). POST returned HTTP 202 with job
`77ddfdfcc65b843bb388ecfe`; terminal `done` after 3 polls (~6 s), not the
15–20 min upper allowance. Backend resolved the scope to
`suggested_additional_references` (`plan scope {"strategy":"operations",
"coverage":"targets","referenceAction":"add","includeKeys":["suggested_additional_references"]}`),
and `result.mode` is `section` even though the payload said `full`. The single
validated operation was `insert_text` appending the Koha citation for *Cisco
data center fundamentals* (the only selected book that is not already listed:
Jena 2023 and Almaweri 2026 are already in the draft's bibliography, so the
engine did not duplicate them). No `grounding_gap`, no `partial_fulfillment`, no
clarification, no refusal — the full-mode request produced a clean `PROPOSED`
proposal, but it did **not** exercise the weekly citation-planning path that the
earlier full-mode run (`42dbc6cd4226132cee82d2ab`, which used instruction "Add
the selected books to Weeks 5-6 of the Learning Plan references.") exercised.
That earlier run showed `repaired`, `citation_plan`,
`partial_fulfillment` and an `unsupported_selection` clarification on
`cmu1j0cma018b9g8k0cl0vf4b`. The routing difference follows the instruction's
target ("where they are relevant" → bibliography section) and the selected-book
ordering; both payloads requested `mode=full`. No capacity/campus-minimum
refusal occurred in either. Terminal JSON:
`/tmp/opencode/retest-r12/scen-fullmode-77ddfdfcc65b843bb388ecfe.json`.

### Bugs / anomalies

- **BUG-1 (C1r, reproduced from the captured run):** an identity-preserving
  APA restyle ("keeping the same sources") silently dropped one of two sources.
  Evidence: C1r cell diff above plus the two backend reviewer log lines. The
  exclusivity/no-addition boundary itself held; severity medium
  (model-layer assessor variance, not a regression in this pass). Not fixed.
- **No new bugs** in the two newly run scenarios. Full mode and Filipino both
  returned `PROPOSED` with `validationErrors=[]`; the Filipino tuple SHA matches
  the canonical §30–§33 value `f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb`
  (also verified byte-identical to `selrem-1` and `gate-success-1`).
- **No new event types or backend anomalies.** Delta of `backend-selrem.log`
  over the two new runs contained only known diagnostics: `[llm-client] ttfb=…`,
  `plan scope {…}`, `grade formula: no unlocked host key in scope — skipping
  formula placement`, `[ai/references] dropped 1 outline topic(s) not anchored
  to the course subject: <p><strong>CARE WEEK</strong></p>`, and the two
  reviewer lines. No 422/5xx, exceptions, crashes, or transport retries.
- **OBS-1 (pre-existing, already recorded in §36 above):** `partial_fulfillment`
  counts regenerated citation lines, not selected books. Still visible in the
  Filipino run ("3 citations were requested and 2 were matched" for 3 books).

### Blocked scenarios (one-line reasons)

- **A#3 / D1 / W4 positive path** — blocked: `KOHA_MIN_CITES=10` plus
  `total_limit_exceeded` on this draft's Section VI make a new campus-cited
  addition impossible in those weeks (citation-grounding/policy, not scope).
- **True bibliography mode** (`sourceMembership !== "weekly"`) — blocked: the
  clone's only template maps its sole references entry as confirmed
  `referencePurpose: "additional"`, so `allowsIndependentWeeklySources` is
  always true; reaching bibliography mode needs a template/config write
  (§31.6).

### Counts

Transport retries: **0** for both new runs (full: 3 polls; Filipino: 6 polls;
0 session refreshes; no auth 401/403). Cookies were refreshed before each POST
and the repo-root helper copy deleted each time. No proposals applied or
dismissed; DB interaction SELECT-only apart from the pipeline's normal proposal
persistence. PROPOSED count measured after both runs: **68** (baseline 62 at
§34 + 2 from the earlier §36 pass + 2 from these runs; C2r failed, no proposal).
Draft unchanged: `updatedAt 2026-11-15T04:52:23.033Z`, 160 723-byte `contents`
JSON. Terminal JSONs saved as `scen-fullmode-77ddfdfcc65b843bb388ecfe.json` and
`scen-fil-a85b2d260293480dc6514a42.json` under `/tmp/opencode/retest-r12/`.

---

## 37. BUG-1 FIXED — restyle no longer drops a prior citation on assessment downgrade (2026-11-17)

**BUG-1 (§36) is FIXED in commit `84f23abc`** (`fix(ai): retain prior citations when a restyle re-assessment downgrades them`).

### Root cause (exact site)

`backend/src/modules/ai/generation/reference-postprocess.js` →
`planSectionReferenceCitations()`. On a restyle the model regenerates the cell
from the sources it already cites, then `planWeeklyCitations()` re-assesses
those sources as if they were new. The evidence reviewer (`evaluateTopicEvidence`)
could not re-anchor one prior quote and downgraded that verdict to unsupported
(the live log line "1 supported verdict(s) had a missing, trivial, or
non-contained quote; downgraded to unsupported"). The planner only emits sources
with a supported verdict, so the downgraded PRIOR source was omitted from the
mapping and the composed cell — already-accepted content was treated like a
failed NEW addition and silently deleted. The exclusivity/no-addition guard
itself held (no 422, no unselected source), so this was a retention bug, not a
guard bypass. Confirmed by the debug trace: the pre-edit cell held both sources,
the model restyled both, but the mapping carried only Jena (`presentIds` = Jena).

### Fix

After planning, `retainDowngradedPriorSources()` restores any prior source the
planner dropped. It reads the pre-edit cell's citation lines (always present in
`currentContents` — the server-owned `_referenceMapping` is stripped from client
contents), resolves them through the registry already built from that cell, and
for a prior record missing from the mapping re-emits the model's restyled line
that resolves to the same identity. The retained source gets a title-anchored
`credited` edge (the planner's own `direct_phrase` basis), flows through the
prior-identity resolution path, and the cell/hash/status are recomputed and
re-validated. A downgraded NEW source is never restored (it is not among the
pre-edit identities), so the new-addition rule is intact. `M=0`/`M=N` paths,
exclusivity, exactness, staleness/mapping-hash guards and the clarification
question are unchanged. The generated (restyle) cell lines are captured BEFORE
the planner rewrites the working cell to its supported subset.

### Regression tests (in `backend/tests/ai-citation-selection-refusals.test.js`)

- **"BUG-1: a restyle whose re-assessment downgrades one prior verdict retains BOTH prior sources"** — the bug shape: planner drops one prior source; the composed cell and mapping still bind both prior identities, restyled, with no unselected addition and no throw. Verified to FAIL when the retention helper is disabled.
- **"BUG-1 guard: a downgraded NEW (non-prior) source is still not added"** — a downgraded non-prior source is not retained; the new-addition rule holds.

### Gates

- Focused (`ai-citation-selection-refusals` + `ai-operation-references` +
  `ai-topic-citation-contract` + `ai-intent-validation`): **127/127 pass, 0 failures**.
- Full suite vs `/tmp/opencode/retest-r12/final2-failures.txt`: **38 known failures, ZERO new** (1539 pass; exact name-for-name match).
- `npx eslint` clean on both touched files.

### Live proof (clean code, exact C1r scenario)

Instruction: "Rewrite the citations in the Weeks 5-6 references cell in APA
format, keeping the same sources." (segment mode, key `learning_plan`,
`exclusiveBooks: true`, no selected books — same payload shape as the original
C1r). The backend still logged the downgrade
("1 supported verdict(s) ... downgraded to unsupported" + "1 ... re-anchored
after one bounded re-quote"), i.e. the fix worked under the exact bug condition.

- **jobId `b733e6e6593ce6ba15804f90`** — status `done`, HTTP 200, no 422,
  `validationErrors=[]`, no clarification; zero unselected additions; BOTH prior
  sources retained and restyled in APA. Terminal JSON:
  `/tmp/opencode/retest-r12/bug1-verify-b733e6e6593ce6ba15804f90.json`.
- Verbatim Weeks 5-6 references cell:
  `Almaweri, A. H. M. (2026). Routing & switching. Zenodo. https://doi.org/10.5281/zenodo.18320931`
  `Jena, S. R. (2023). Cisco Packet Tracer implementation: Building and configuring networks. Zenodo. https://doi.org/10.5281/zenodo.8041398`

Earlier verification run with the same final logic: jobId
`2251a4c1269b4570de9e3e02` (status `done`, both sources retained, no additions).

### Scope / rules

DB interaction was SELECT-only (no applies or dismissals). Draft `updatedAt`
unchanged (`2026-11-15T04:52:23.033Z`). PROPOSED count: **76** at end (baseline
68 at §36 + 8 successful verification proposals; one debug run failed before
persisting). Transport retries: **0** (all POSTs and polls returned on first
attempt; cookies refreshed before each POST per protocol). No merge/push. This
entry proves only the BUG-1 retention fix, not any broader change.

---

# Section 38 — Merge-readiness code review (2026-11-17)

Independent review of branch `feature/user-book-selection`. Task named HEAD
`2ab45e32`; actual HEAD reviewed is `eef6b2fd` (4 commits ahead: 3 docs +
the BUG-1 fix `84f23abc`). Working tree had one uncommitted, unrelated
`frontend/next.config.ts` edit (`proxyTimeout: 120_000`) and untracked probe
scripts — neither is part of the committed branch, and fallow's working-tree
scan included the `next.config.ts` edit but no committed `next.config.ts` diff
exists. Review was READ-ONLY: no fix, merge, rebase, push, config or model
change; DB interaction SELECT-only (no applies/dismissals).

## Verdict: READY-WITH-CAVEATS

The branch is functionally coherent and its new guards are well tested on the
live weekly path (focused suites 127/127; full suite at the 38-failure baseline,
zero new). Nothing found is a correctness blocker for the instructor's weekly
book-selection flow, which is the feature's shipped scope. Three caveats must
be explicitly accepted before prod (none requires a new commit to merge, but
each is a real, evidenced risk the owner should sign off on):

- **C1 — section-level exclusivity guard uses string matching, not identity.**
  `backend/src/modules/ai/generation/section-reference-postprocess.js:164-184`
  (`assertExclusiveReferences`, anchor `chg:128e9f3f5c1a5923`) compares new lines
  to selected records with `matchesFormattedCitation` only, with no prior-identity
  resolution — unlike the weekly finalizer
  (`reference-postprocess.js:1127-1153`), which resolves prior lines through the
  registry (`byLine` / `priorBooks`) so identity-preserving restyles are not
  mistaken for new additions. A restyled or URL-bearing pre-existing citation on
  the single-call/section path can be refused as an unselected addition — the
  same class BUG-1 fixed for weekly cells (§37). No focused test drives
  selected-books + restyled pre-existing citations through
  `postProcessSectionReferences` (only the weekly finalizer is covered). Caveat
  accepted only because every production template in the clone maps references
  as `referencePurpose: "additional"` → weekly path (§31.6/§36); the section path
  is reachable when a bibliography-mode template is configured. Verify before
  enabling such a template.
- **C2 — "exclude" answer state is UI-local and not persisted.**
  `frontend/src/modules/syllabus/hooks/use-draft-syllabus-ai.ts:548-563` (anchor
  `chg:e408de6d971520d0`): `resolvedClarificationKeys` lives in React state and
  resets on `runGenerate` (`:255`) and on reload; `fromRecord` re-derives the
  question from group metadata with a fresh empty key list
  (`proposal-service.js:716-744`). The card therefore reappears after reload
  until the instructor answers again. Apply is unaffected (the proposal already
  excludes the book) and "move_to_additional" correctly starts a fresh guarded
  request with the exact `bookIds`. This is a UX/product call, not a data bug —
  confirm re-prompting after reload is intended.
- **C3 — the closed clarification enum is defined in three places.**
  `shared/schemas/topic-citation.schema.ts:145-161` (anchor
  `chg:9692c6eeff998ad8`) defines `ClarificationSchema` / `ClarificationOptionSchema`,
  but no runtime consumer imports them (0 imports in `backend/src` or
  `frontend/src`); `proposal-service.js:712-744` hand-rolls `CLARIFICATION_OPTIONS`
  for hydration validation and the frontend has a parallel `AiClarification`
  type (`frontend/src/modules/syllabus/types/ai.ts:56-63`). The values are
  consistent today (the hydration test rejects `include_anyway`), and `shared/dist`
  is gitignored + rebuilt on publish, so the build is compatible — but the
  shared schema is documentation-only and can drift. No test imports the shared
  schema (fallow `test_adjacency: none`). Confirm whether the shared schema is
  meant to be the enforced single source of truth.

## Graph-grounded review (fallow)

Command: `fallow review --base main --walkthrough-guide --max-decisions 40 --format json`.
Triage: 175 files / 531 hunks / 27 456 net lines, `risk_class: high`,
`review_effort: deep_dive`. Snapshot `graph:39136a593752bcf0`. 5 decisions
surfaced (27 collapsed below the cap); 31 signal IDs emitted. 8 independent
slices along graph-proven seams (orientation only, not a split demand).
`deltas` all empty: no boundary introduced, no cycle, no public API added, no
dependency added/bumped.

Agent-contract round-trip (`--walkthrough-file`): **9 judgments accepted, 0
rejected, snapshot fresh**. Accepted framings (all `deterministic: false`, not
gating):

- `sig:ac1cba9f42d4c298` — `require-user.ts` changes retry behavior, not its
  interface: 88 out-of-diff importers (blast 264), retry widened from
  ECONNREFUSED-only to ECONNRESET/ETIMEDOUT/generic "fetch failed" with up to
  1.5s added latency; changed test importer exists — `consider` (compatibility).
- `sig:30ad48cae2bbc868` — `book-lookup/index.js`: 13 out-of-diff importers
  flagged, but no export line changed in the diff — import-site signal, not a
  contract break — `fyi` (compatibility).
- `sig:742025bce7e1b8f7` — `citation-matching.js`: 12 out-of-diff importers,
  no export line changed — `fyi` (compatibility).
- `sig:46afa3038717cba7` — `citation-policy.js`: 7 out-of-diff importers; only
  export change is additive `reconcileCitationRequest`, 6 pre-existing exports
  unchanged — `fyi` (compatibility).
- `sig:34f0f814e63b09d0` — `llm-call.js`: 6 out-of-diff importers, no export
  line changed (internal changes only) — `fyi` (compatibility).
- `chg:128e9f3f5c1a5923` — section-level exclusivity guard inconsistency
  (C1) — `consider` (control-flow).
- `chg:e408de6d971520d0` — clarification answer state UI-local (C2) —
  `consider` (state-ownership).
- `chg:9692c6eeff998ad8` — three definitions of the clarification enum (C3) —
  `consider` (compatibility).
- `chg:bb5acce4e1dda932` — trust boundary: no new injection surface. Card
  renders titles/lines as escaped React text; refusal messages use only
  server-computed facts; M1/reviewer prompts label document text as untrusted
  and reviewer prose is no longer interpolated into instructor errors — `fyi`.

## Review lenses

- **Guard consistency** — weekly finalizer guards are identity-aware and
  live-shape-tested; the section-level `assertExclusiveReferences` is not (C1).
- **Test-shape honesty** — strong: `runWeeklyOperations` deliberately drives
  the LIVE shape (`metadata.operations` planning-time snapshot, authorization
  mutated by the finalizer, empty-op after filtering), the exact §31.8 lesson;
  5 refusal jobIds 5/5 identical, success-path SHA byte-identical
  `f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb`,
  instruction re-gate 3/3, BUG-1 tests fail with the helper disabled (§37).
- **Trust boundaries** — no new injection surface found (see `chg:bb...`).
- **Error handling** — all new refusals are 422 with instructor-actionable
  messages naming the row/line, reason and permitted titles, verbatim e.g.
  `Weeks 5-6 (row 1): 1 citation was requested but only 0 could be matched…`;
  stale/binding conflicts 409 (`topic-citation-state.js:20,51`), expired
  proposals 410 (`ai-update-apply.service.js:232`). The reviewer prose that
  leaked model CoT was removed from user-facing errors
  (`operation-planner.js:251-258` → `"The edit plan could not be validated. No content changed."`).
- **State ownership** — C2.
- **Compatibility** — shared schema additive and built, both consumers aligned;
  all 5 graph "contract-break" signals are non-breaking on inspection (4 have
  no export change, 1 is additive).

## Subtract / deprioritized

Handled deterministically: 60 dead-code, 39 duplication, 220 complexity, 0
styling; not in the discussion (introduced: 16 / 20 / 70 / 0). Deprioritized:
26 units (probes, scripts, test files, config) — escape hatch
`fallow review --show-deprioritized`. One test weakening recorded by fallow:
`backend/tests/manual/book-selection-browser-harness.cjs` uses `xit(` (a manual
harness, not a shipped path).

## 11-commit gap (main → branch)

`git log --oneline feature/user-book-selection..main` lists 11 commits, all
book-sync / admin-sync-log fixes (`2f534ace` … `38547e26`). They touch 17 files,
all under `backend/src/modules/book-sync/**`, `backend/tests/{book-write-paths,koha-*,oapen-*}` and
`frontend/src/modules/admin/{book-sync-logs-sheet,book-sync-model,use-book-sync-monitor}` +
`frontend/test/book-sync-log-groups.test.ts`. File overlap with the branch's 104
changed files: **0**. `git merge-tree <merge-base> HEAD main` reports clean merge
("merged", 0 conflict markers). No conflicts; this branch can take main's 11
commits without touching any file it changed. (Report-only — no merge/rebase
was performed.)

## Verification figures / counts

Focused suites: **127/127 pass, 0 fail** (`ai-citation-selection-refusals`,
`ai-operation-references`, `ai-topic-citation-contract`, `ai-intent-validation`).
Full suite: 38 known baseline failures, zero new (per §37 gate; not re-run here).
PROPOSED count (last measured, §37): **76** (baseline 62 → 68 §36 → 76 §37).
Transport retries (last measured, §37): **0** (all POSTs and polls first-attempt;
cookies refreshed before each POST). No new live generation was run during this
review; these figures are carried forward from §37, not re-measured.

## 39. Merge caveats C2 + C3 fixed (2026-11-17, post-`d502c726`)

Two of the three §38 review caveats were closed. C1 (section-level exclusivity
string matching) is untouched and still needs an explicit owner decision before
a bibliography-mode template is enabled. Apply/replay behavior is unchanged in
this section: the "exclude" answer is a review-state acknowledgement only.

### C2 — "exclude" answer persisted (state ownership)

- **Mechanism chosen (option a):** a dedicated PATCH endpoint
  `PATCH /api/v1/syllabus/:id/ai-updates/:proposalId/clarification` records the
  instructor's answer on the proposal. Chosen over syllabus-level pending-update
  state because the question already lives on the proposal's `groups[].metadata.clarification`
  JSON (no column), so this is the smallest write that keeps answer and question
  co-located. No new table, no schema migration, apply path untouched.
- **Persistence shape:** `proposalService.resolveProposalClarification` rewrites
  that one group's `metadata.clarification` with `resolved: true`,
  `resolvedOption: "exclude"`, `resolvedAt: <ISO>` via a single
  `prisma.syllabusAiUpdate.update({ data: { groups } })`, and updates the in-memory
  proposal so the answer also holds before a reload. `clarificationFromGroups`
  now skips any question with `resolved === true`, so `fromRecord` exposes no card
  for an answered question. Authorization mirrors apply (actor/syllabus checked).
  A failed save rolls the local key back and surfaces an error (no silent loss).
- **Frontend:** `answerClarification("exclude")` calls the new server action
  `resolveClarification` (`frontend/src/modules/syllabus/actions/resolve-clarification.action.ts`);
  `"move_to_additional"` never does (it starts a fresh guarded generation).
  `resolvedClarificationKeys` remains only as the immediate optimistic hide.
- **Reload behavior:** the answered card does NOT reappear. Verified live in
  Playwright: opened the editor, clicked "Don't include", reloaded, re-opened SAM
  — no "Partial citation question" region. Screenshot
  `/tmp/opencode/retest-r12/c23-exclude-persisted.png`. Server check on
  `ai-updates/pending` confirmed `resolved: true`, `resolvedOption: "exclude"`,
  `resolvedAt` on the group and no derived `clarification`.
- **New-generation behavior:** resets correctly. A second canonical generation
  produced a new proposal whose group clarification is unresolved and whose card
  appears fresh after reload.

### C3 — single source of truth for the clarification enum

- **Runtime imports now:** `shared/schemas/topic-citation.schema.ts` owns
  `ClarificationOptionSchema` / `ClarificationSchema`. Backend
  `proposal-service.js` imports `ClarificationOptionSchema` from
  `@syllabus-system/shared` (CommonJS) and derives `CLARIFICATION_OPTIONS` from
  `ClarificationOptionSchema.options`; the hand-rolled `["exclude","move_to_additional"]`
  array is removed. Frontend `types/ai.ts` imports the `Clarification` /
  `ClarificationOption` types from the same package and the card, hook and layout
  assistant annotate against `ClarificationOption` — no parallel value list.
- **Environment note:** this checkout's `backend/node_modules` is a symlink to
  the sibling `main` clone's `node_modules`, whose `@syllabus-system/shared`
  resolves to that clone's gitignored `dist` (built before this schema existed).
  `shared/package.json` build was run here (`pnpm --filter shared build`) and the
  fresh gitignored `dist` was copied into that shared build output so the backend
  resolves the schemas at runtime. Verified from `backend/`: CJS and ESM
  `require`/`import` of `@syllabus-system/shared` both return
  `ClarificationOptionSchema.options === ["exclude","move_to_additional"]` and a
  `ClarificationSchema` object. No source/config file in that clone was changed.
- **Drift detection:** frontend test `test/clarification-options-shared.test.ts`
  imports the schema from the shared package and asserts the two UI answer
  options are accepted, `include_anyway` is rejected, and the enum is exactly
  `["exclude","move_to_additional"]`. Backend tests in
  `ai-citation-selection-refusals.test.js` assert hydration accepts shared-schema
  options, rejects `include_anyway`, hides a resolved question, and persists the
  answer shape.

### Verification results

- **Backend focused** (`ai-citation-selection-refusals`, `ai-operation-references`,
  `ai-topic-citation-contract`, `ai-intent-validation`): **130/130 pass, 0 fail**.
- **Backend full suite:** **1542 pass / 38 fail / 7 skipped**; the 38 failures
  are a byte-for-byte name match against `/tmp/opencode/retest-r12/final2-failures.txt`
  (**zero new**).
- **Backend eslint:** changed files clean; the one `boundaries/dependencies` error
  reported in `syllabus.controller.js` is a pre-existing line (`require("../ai/generation/proposal-service")`
  in `listPendingAiUpdates`), not introduced here.
- **Frontend vitest:** 1 pre-existing failure (`topic-sdgs.test.tsx`,
  "Selections preselects SDGs…"), confirmed alone; 6 additional failures in the
  full run were 5s timeouts under load and all pass in isolation. New test passes.
- **Frontend tsc --noEmit:** clean. **Frontend eslint:** changed files clean;
  10 pre-existing errors elsewhere (e.g. `deadline-badge.tsx` react-hooks/purity).
- **Shared rebuild:** `pnpm --filter shared build` succeeded; both consumers
  resolve the runtime import (see environment note above).
- **Live canonical case** `c23-1` (jobId `649673902c8313040f124460`): status
  `done`; supported `[cmu7buefd025n7q8k2gc8hutj, cmua6pvec021hfu8kj5qnmfaw]`,
  unsupported `[cmu1j0cma018b9g8k0cl0vf4b]`, reason
  `requested_addition_count_unmet`; clarification SHA
  `f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb`
  (matches known-good); `options` are the shared-schema values; no behavior
  change otherwise. Result saved to
  `/tmp/opencode/retest-r12/c23-1-649673902c8313040f124460.json`.
- **Transport retries:** 0 (both generations first-attempt). Cookies refreshed
  before each POST phase.
- **PROPOSED count:** **78** at end of verification (76 baseline + 2 from the
  two live generations; no applies/dismissals). No merge/push performed.

## 40. Expanded test batch 2 (2026-11-17, HEAD `486f1fc8`)

Test round only — no source/backend/frontend edits, no merge/push/deploy, no `ai_config`
change, no migrations. DB `syllabus_catalog_prod_clone_20261103` (SELECT-only except the S3
applies, each restored). Backend :5000 ground truth log `backend-c23.log`. Provider
deepseek-v4-1-flash-1017 (mistral). Draft `cmweqs6rl0002u9senxnps20m`. Evidence archived
under `test-records/retest-r12/batch2/` (worktree) — `/tmp` is reboot-vulnerable; retest-s3…r10
are already lost, so `test-records/retest-r12/` is now the sole surviving evidence set.

### Per-scenario verdicts

| # | Scenario | Verdict | Key evidence |
|---|---|---|---|
| S1.1 | Two parallel submissions (gap 7) | **PASS** | cc-1 `cc251b75db36a35c7301a42c`→`prop_a2f6b…`, cc-2 `84e6db8e8f9e37fec1d7f844`→`prop_e2843…`; both done 30s; UI hydrates newest (cc-2) — latest-only limitation unchanged |
| S1.2 | Stale-accept older of two PROPOSED | **PARTIAL / honest** | API accept of older `prop_a2f6b…` returned **HTTP 200** (zero-delta apply) — not stale because draft unchanged; restore verified. 410 surfacing separately: expired `prop_5841a75e…` → `HTTP 410 {"message":"Proposal has expired. Please generate a new suggestion."}` (fix 1fe7404b toast path) |
| S1.3 | Poll-500 injection (defect 5, 3d4e65fd) | **PASS** | aborted 1× `GET /api/auth/get-session`; job `002e3c35…` still `done`; composer recovered **automatically, no reload**; no error toast, no stuck spinner |
| S2 | move_to_additional end-to-end (gap 3) | **PASS** | mv-1 job `790ef525…`, clarification SHA `f423d4d4…`; UI Move → `prop_ed3261ffdff960f0cf925e24` targets `suggested_additional_references`, `requestedCount:1`, inserts only `Cisco data center fundamentals` (cmu1j0cma…); **clarification did NOT re-render** (bounded, no loop) |
| S3.1 | Apply with genuinely NEW lines (gap 5) | **HONEST-REFUSAL** | Weeks 4/8/18 (the only never-cited weeks) all fail closed — job `f15dc7f5…`/`4b1e3ffa…`/`71fbc3d7…`: "provider unavailable" / "no supported evidence". No fabrication; not forced |
| S3.3–3.4 | Apply-after-exclude + restore (gap 5) | **PASS** | exclude `prop_2e65c950…` (200 `{"resolved":true}`) then apply (200, APPLIED, 0-delta); applied cell 404 bytes SHA `a3f0700d…` byte-identical, excludes cmu1j0cma…, keeps both supported; restore API 200, contents SHA == baseline (excl. server-owned `_referenceMapping`) |
| S4 | Exclusive OFF positive contrast (gap 4) | **PARTIAL** | nonex-1 job `cd92f78b…`, clarification SHA identical to ON (`f423d4d4…`), `operations:[]`, no unselected books added — **contrast still-unproven** (OFF behaves like ON; honest refusal, not positive inclusion) |
| S5.1 | Filipino UI rendering (gap 6) | **PASS** | fil-b2 job `0d0871e5…` SHA `f423d4d4…`; card renders region prose + both buttons "Don't include" / "Move to Suggested Additional References"; no leaked reviewer prose, no encoding artifacts (`fil-ui.png`) |
| S5.2 | Search fail-closed (gap 8) | **FAIL (fail-open)** + select PASS | nonsense queries ALWAYS return 8 books (sim 0.26–0.31 vs 0.25 floor) — `cisco` top-8 shows 0.842 vs 0.50 baseline; distinct IDs PASS (8 distinct `data-book-id`), select→submit `"selectedBookIds":["cmu7bueld027c7q8kw8j6rzb1"]` PASS |

### PROPOSED delta
78 at start → **86** at end (+8). Breakdown: +2 (cc-1, cc-2), +1 (mv-1), +1 (pollinj-2,
the S1.3 injection job), +1 (nonex-1), +1 (fil-b2), +1 (S2 follow-up Move), +1 (S5.2 submit
full-mode job) = 8 created; the S1.2 older-proposal apply flipped one existing row to APPLIED
(APPLIED 8→9) and was restored via API (contents only; the row stays APPLIED). Failed S3
attempts (Week 4/8/18) created no proposals. Transport retries: **0**.

### Gaps that REMAIN (blocked on decisions, not effort)
- **Bibliography mode** (`sourceMembership !== "weekly"` true-path) — untested; single template.
- **C1 guard** — prior-lines-preserved stays only partly exercised (no genuine new-line apply on
  this fixture; see S3.1 honest-refusal).
- **Search fail-closed (gap 8)** — NOT closed. The vector floor (0.25) admits nonsense at
  0.26–0.31 similarity; needs a relevance threshold or keyword-required mode. This is a real
  defect surfaced by this batch.
- **Exclusive OFF positive contrast (gap 4)** — still unproven (the OFF path refuses honestly).
- **Prod smoke** — not run (test round; prod untouched).

### Artifacts
`test-records/retest-r12/batch2/` (SCEN-NOTES-BATCH2.md, per-scenario logs/json/screenshots,
run-case-b2.js, snapshot-live.cjs, s2s5-combined.cjs, s5-search-v4/…, s5-submit-v4…).
Full archive `test-records/retest-r12/` committed first as `test(archive): preserve retest-r12
evidence artifacts` before any batch-2 work.

## 41. Search fail-closed fix — calibrated, deployed (2026-11-17, `7ab1f879`)

The Books-tab search previously failed **OPEN**: garbage queries returned 8 books because a
few tail cosine similarities (0.26–0.44) cleared the repository's 0.25 default floor. An
absolute per-result floor alone cannot discriminate — the useful signal is the **query-level
top-1 similarity**. Fix is **service-layer only** (`book-lookup.service.js` + `utils/constants.js`);
`embedding.repository.js` is intentionally UNTOUCHED so the citation pipeline's
`catalog-evidence.js:136` still inherits 0.25 and `reference-repair.js` still passes explicit
0.28. No migrations, no config/`ai_config` change, DB SELECT-only.

### The fix and calibration

- Named constants in `backend/src/modules/book-lookup/utils/constants.js`:
  `SEARCH_QUERY_MIN_TOP_SIMILARITY = 0.47` (whole-query gate) and
  `SEARCH_RESULT_MIN_SIMILARITY = 0.35` (per-result floor).
- `vectorSearch()` now passes `minSimilarity: 0.35` explicitly to
  `findBooksByVectorSimilarity` (previously no arg → inherited 0.25).
- `hybridSearch()` computes `topSimilarity = max(vecResults[].similarity)` right after the
  parallel fetch and returns `[]` when it is `< 0.47` — before any keyword/vector merge, so
  even a coincidental keyword hit cannot survive a garbage query. Gate decision is debug-logged
  (`query`, `topSimilarity`, `gate`). With `useVector: false` (keyword-only) no gate applies.
- Calibration source: 16-query battery on `syllabus_catalog_prod_clone_20261103` (29,870 books),
  archived verbatim in `test-records/search-analysis/` (`analyze.cjs`, `rules.cjs`,
  `verify-design.cjs`, `verify-live.cjs`, `results.json`, `run.log`). Garbage top-1 ceiling
  `0.4428` ("lorem ipsum dolor sit amet"); weakest genuine query `0.5185`
  ("pagpapatupad ng web system") — a clean `0.0757` gap. Gate 0.47 leaves margins
  `0.0272` (garbage) and `0.0485` (real). `verify-design.cjs` re-run against the committed
  constants confirms all 5 garbage queries rejected, all 6 EN + 2 Filipino queries retained.

### Prod verification (31,483 books — larger than the 29,870-book clone)

Throwaway node probe on the VPS loaded `.env` via the app's db module and called the live
`embedOne` → `findBooksByVectorSimilarity` → `searchBooks` on prod data directly; deleted
afterward. Top-1 similarities are essentially identical to the clone, so the gate transfers.

| Query | Class | Pre-deploy top-1 | Post-return (pre) | Post-deploy top-1 | Post-return |
|---|---|---|---|---|---|
| `zzqqxx99887766nonsense` | garbage | `null` (no row ≥ 0.35) | 8 | `null` (logged gate `topSimilarity=0`) | **0** |
| `qqqzzz` | garbage | `0.381425187757658` | 8 | `0.381425187757658` | **0** |
| `0xDEADBEEF` | garbage | `null` | 8 | `null` (logged `topSimilarity=0`) | **0** |
| `asdfghjkl` | garbage | `0.4055002871453999` | 8 | `0.4055002871453999` | **0** |
| `lorem ipsum dolor sit amet` | garbage-borderline | `0.44280440978900026` | 8 | `0.44280440978900026` | **0** |
| `cisco packet tracer` | real | `0.566379878901237` | 8 | `0.566379878901237` | 8 |
| `pagpapatupad ng web system` | real (weakest) | `0.518453536217987` | 8 | `0.518453536217987` | 8 |

Pre-deploy gate: **PASS** — every garbage top-1 `< 0.47`, both real queries `≥ 0.47` and all 8
results surviving the 0.35 floor. Post-deploy: garbage queries now return **0**, real queries
**unchanged at 8** (all real `kept >= 0.35` = 8).

### Verification and blast-radius guard

- New `backend/tests/book-search-fail-closed.test.js` (18 deterministic unit cases, injected
  vectors — no live ONNX/DB): 4 groups — garbage→0 (5), real/Filipino retained (8),
  niche/boundary (3: 0.4699→0, 0.47 accepted, no-vector→0), blast-radius (2). All pass.
- Focused book-lookup suites (new + `ai-catalog-search` + `catalog-evidence-scoping`): **35/35 pass**.
- Full backend suite: **1590 pass / 38 fail / 7 skipped**; the 38 failures are a byte-for-byte
  name match against `/tmp/opencode/retest-r12/final2-failures.txt` (**zero new**).
- eslint clean on both touched source files and the new test.
- Blast-radius assertions: repository `findBooksByVectorSimilarity` with NO `minSimilarity`
  still emits `0.25` in the SQL values (citation-pipeline discovery untouched); the service
  passes `0.35` explicitly.
- Deploy: merged feature branch into parent `main` (fast-forward), pushed `Agaseeyyy main`
  `486f1fc8..7ab1f879`; drone-ssh picked up `7ab1f879`, `pm2 syllabus-system` back **online**.

## 42. Breadth batch 3 — 26 live generation runs (2026-11-17, HEAD `bd8f7393`)

TEST-ONLY breadth matrix across 7 syllabi (5 IT + BSCS + BLIS): 26 runs, sequential, 75 s gaps,
60–90 s cadence, one job at a time. No applies, no code changes, no merges/pushes, no migrations.
DB writes were only those the generation endpoint itself persists; all proposals remain **PROPOSED**.
Artifacts: `test-records/breadth-batch/` (specs, per-run payload/terminal/events/proposal/result/
timings/quality/notes, runner + batch + quality scripts, README).

### Environment and preconditions

- Backend :5000 on `bd8f7393`; `/healthz` is auth-gated (401 without cookie) — verified 200 with cookie.
- Search fail-closed fix re-verified live: `POST /api/v1/book-lookup/search` with
  `zzqqxx99887766nonsense` → `{"ok":true,"books":[]}` (0 results); `packet tracer` → 8 results.
- All 7 syllabus ids and all 19 book ids verified by SELECT before first use. Tables are singular
  (`syllabus`, `book`, `syllabus_ai_update`); course identity lives in `contents.course_code`.
- Cookies die ~20 min; the batch driver refreshes proactively every 12 min and on any 401
  (draft-read exit 2 or poll exit 4). 4 auth expiries occurred and were recovered.

### Per-run verdict table

| # | Tag | Syllabus | Mode / keys | Books | Status | Verdict |
|---|---|---|---|---|---|---|
| 1 | F1-IT101 | S1 | full | — | done 74.7 s | PASS |
| 2 | F2-IT101 | S1 | full | intro-computing ×3 | done 70.1 s | PASS w/ finding (0/3 selected supported) |
| 3 | F3-IT101-LP | S1 | segment [learning_plan] | — | done 34.0 s | PASS w/ finding (`N/A` refs) |
| 4 | F4-IT101-MULTI | S1 | segment [LP, CO, AAT] | — | done 46.7 s | PASS w/ finding (`N/A` refs) |
| 5 | F6-IT101-SEQ1 | S1 | segment [learning_plan] | — | done 41.9 s | PASS |
| 6 | F6-IT101-SEQ2 | S1 | segment [refs] | — | done 16.8 s | PASS (coherent with SEQ1) |
| 7 | F1-RESEARCH | S5 | full | — | done 123.0 s | PASS |
| 8 | F2-RESEARCH | S5 | full | research ×2 | done 13.5 s | **FAIL — scope defect** |
| 9 | F3-RESEARCH-REF | S5 | segment [refs] | — | done 23.8 s | PASS |
| 10 | F5-RESEARCH-EDIT | S5 | segment [LP] revision | — | failed 26.1 s | FAIL — correct refusal, HTML leak |
| 11 | F2-CAPSTONE | S4 | full | capstone ×3 | done 19.4 s | **FAIL — scope defect** |
| 12 | F4-CAPSTONE-MULTI | S4 | segment [CO, LP] | — | done 36.9 s | PASS w/ finding (`N/A` refs) |
| 13 | F3-CAPSTONE-EXCL | S4 | segment [LP] exclusive | capstone ×5 | failed 27.4 s | FAIL — exclusive boundary |
| 14 | F1-PROGRAMMING | S6 | full | — | done 67.3 s | PASS |
| 15 | F3-PROGRAMMING-COUNT | S6 | segment [LP] | DSA ×2 | failed 2.6 s | FAIL — clarification (correct) |
| 16 | F5-PROGRAMMING-EDIT | S6 | segment [LP] revision | — | done 22.0 s | **FAIL — silent no-op** |
| 17 | F2-NETWORKING | S2 | full | packet-tracer + networking | failed 22.4 s | FAIL — citation shortfall |
| 18 | F3-NETWORKING-TAG | S2 | segment [LP] FILIPINO | packet-tracer | failed 10.0 s | FAIL — duplicate guard (correct) |
| 19 | F3-NETWORKING-EXCL | S2 | segment [LP] exclusive | packet-tracer | failed 28.3 s | FAIL — exclusive (correct) |
| 20 | F2-BSCS | S-BSCS | segment [LP] | intro-computing ×2 | 400 submit | BLOCKED — fixture |
| 21 | F3-BSCS-REF | S-BSCS | segment [refs] | — | 400 submit | BLOCKED — fixture |
| 22 | F2-BLIS | S-BLIS | segment [LP] | LIS ×2 | 400 submit | BLOCKED — fixture |
| 23 | F1-BLIS-FULL | S-BLIS | full | — | 400 submit | BLOCKED — fixture |
| 24 | F3-BLIS-REF | S-BLIS | segment [refs] | — | 400 submit | BLOCKED — fixture |
| 25 | F4-BSCS-MULTI | S-BSCS | segment [LP, CO] | — | 400 submit | BLOCKED — fixture |
| 26 | FIL-BLIS | S-BLIS | segment [LP] FILIPINO | cataloging | 400 submit | BLOCKED — fixture |

Totals: 8 PASS · 3 PASS-with-finding · 8 executed FAIL (4 correct refusals, 1 correct duplicate
guard, 2 scope defects, 1 silent no-op) · 7 BLOCKED at submit by the BSCS/BLIS fixture gap.

### Quality findings

- **Full mode is not authoritative when an instruction is present.** F2-RESEARCH and F2-CAPSTONE
  both sent `mode:"full"` and both were silently narrowed to `suggested_additional_references`
  only (`REFINE`), in 13.5 s and 19.4 s, with **no clarification card**. Evidence (F2-RESEARCH):
  event `authorized` → "Resolve the requested changes within suggested_additional_references".
  The same syllabus with no books (F1-RESEARCH) produced 9 sections, so this is instruction-driven,
  not fixture-driven. The request-strategy classifier overrides `mode`; the instructor sees a
  references-only proposal after asking for a full build.
- **Revision can produce an empty change set and still report `done`.** F5-PROGRAMMING-EDIT
  ("Regenerate the references in Week 4 using APA 7 style") returned `done` with group
  `REFINE:learning_plan` and `changes: {"values":[]}`. The event stream *did* detect the shortfall
  (`partial_fulfillment`: "3 citations were requested and 1 was matched"; `clarification`: "2 selected
  books could not be supported … carried as a question on the proposal"), but
  `proposal.requiresClarification` and `terminal.requiresClarification` are both **false**, so the
  clarification never reaches the UI. Applying the proposal would change nothing.
- **Placeholder leakage into submitted cells.** Segment runs F3/F4/F6-SEQ1 and F4-CAPSTONE-MULTI
  each emit 2 reference values that are the literal string `N/A`. Full runs do not.
- **Selected books are a priority hint, not a guarantee.** F2-IT101 selected 3 intro-computing
  books; the event read "3 instructor-selected catalog book(s) will be prioritized" then
  "**0 supported candidate(s), 27 candidate(s) considered**". None of the 3 titles appears in the
  result. Fail-closed evidence check working, but the instructor's selection had no visible effect.
- **Week labels in refusals leak raw HTML.** F5-RESEARCH-EDIT:
  `Week <p style="text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1.15"><span>Weeks 4</span>…6 Hours</p> (row 3) …`.
  The refusal logic is correct (invented "Muratovski, G. (2022)" refused); only the label is unstripped.
- **HTML entity leak in quoted titles.** F3-NETWORKING-EXCL quotes `Routing &amp; Switching`.
- **Correct guards observed (rubric passes).** Scope-mismatch clarification (F3-PROGRAMMING-COUNT:
  "The request targets course_outline, but the current selection is learning_plan…",
  `requiresClarification:true`); duplicate suppression (F3-NETWORKING-TAG, `CONSTRAINT_VIOLATION`,
  `requiresClarification:true`); exclusive-mode enforcement (F3-NETWORKING-EXCL refused a model-invented
  "Almaweri … Routing & Switching" citation and cited **zero** unselected books).
- **Filipino parsing works.** Both Filipino runs resolved scope, weeks and the selected book
  correctly; no language-mixing artifacts in the emitted messages.
- **M2 model event present on every executed run** (`deepseek-v4-1-flash-1017` via
  `https://api.mistral.ai/v1`, provider `openai.chat`). No 500s in any run.

### Search-gate observations

No real query was killed during the batch. The fail-closed gate was re-verified directly
(garbage → 0, `packet tracer` → 8). Every executed run that reached citation planning produced
catalog-backed references with Koha links; no run failed because a genuine query returned nothing.
The two citation failures (F2-NETWORKING, F3-CAPSTONE-EXCL) were evidence-matching refusals on
model-invented citations, not search-gate rejections.

### New defects (candidate, not fixed — test-only task)

1. `mode:"full"` silently narrowed to a references-only `REFINE` by the request-strategy classifier,
   with no clarification card (F2-RESEARCH, F2-CAPSTONE).
2. Revision can return `done` with an empty `changes.values` and a clarification event that never
   propagates to `proposal/terminal.requiresClarification` (F5-PROGRAMMING-EDIT).
3. Literal `N/A` written into `references` cells by segment runs.
4. Raw HTML week labels interpolated into refusal messages (F5-RESEARCH-EDIT).
5. `&amp;` HTML entity leak in quoted citation titles (F3-NETWORKING-EXCL).
6. Duplicate-suppression and exclusive-validation failures end as `status:failed` with
   `requiresClarification:false`, giving no actionable next step (F3-NETWORKING-TAG, F3-CAPSTONE-EXCL).
7. An aborted client poll does not cancel the server-side job; a retry created an orphan proposal
   (`prop_27f07ff66bc4ea3ea7fae5e6`) — accounts for +14 PROPOSED against 13 recorded proposals.

### Fixture gap (blocks 7 runs)

Both imported syllabi have `selectedProgramOutcomes = []` (verified by SELECT on `syllabus`).
`creationContext` rejects the submit with HTTP 400:

- BSCS: "The program chair must configure this program's PO/PI catalog. The program chair must
  configure the program signatory. Select at least one program outcome."
- BLIS: "The program chair must configure this program's PO/PI catalog. Select at least one program
  outcome."

So the BSCS/BLIS half of the matrix (runs 20–26) never reached the pipeline. The partial-fill /
year-floor watch on BLIS could not be exercised. Fixing it needs a PO selection on each imported
syllabus — a fixture change, outside this test-only task.

### Delta and wall time

PROPOSED **86 → 100 (+14)**. APPLIED unchanged at 9; REJECTED unchanged at 25. No applies performed.
Generation wall time across the 19 executed runs: **11.8 min** (first event 2.4–4.6 s; terminal
2.6–123.0 s). Full batch wall time including gaps, retries and auth refreshes: ~46 min.

## 43. Clarification fixes — scope-conflict + empty-change-set (2026-11-17, code `e41a1d23`)

Two approved clarification fixes from the §42 breadth findings. Both land in ONE production file,
`backend/src/modules/ai/ai.service.js`; the classifier (`request-strategy.js`), `proposal-service.js`,
shared schemas and the frontend are untouched. Commit 1 `e41a1d23`
(`fix(ai): surface scope-conflict and empty-change-set clarifications`).

### Fix #1 — full mode silently narrowed to references-only (the "silence" defect)

`runSyllabusSuggestion` now captures `wasExplicitFullMode = mode === "full" && !targetSection &&
!(includeKeys?.length)` right after the mode destructure (ai.service.js:590). After the existing
`strategyOutsideSelection` guard and before the strategy rewrite chain (ai.service.js:959), when
the classifier returns a non-`regenerate_full` / non-`whole` strategy that routes to a strictly
smaller set of sections, the run emits a `clarification` event and throws `AppError(message, 422)`
with `requiresClarification = true` — the same terminal shape as the proven F3 scope-mismatch:
`status:failed`, `reasonCode: GENERATION_FAILED`, populated `clarificationPrompt`, no proposal, no
generation call. The message names BOTH choices:

> The instruction reads as a `<keys>`-only change, but you chose a full-syllabus regeneration. Choose either the `<keys>`-only change or a full regeneration.

Guard preconditions deliberately skip: a classifier that already set `requiresClarification`
(the pre-existing branch above wins), `strategy:"regenerate_full"`, `coverage:"whole"`, and any
segment/section mode. "All keys" is the **AI-editable section catalogue the classifier routes
among** (`isAiEnabledVariable` / `isAiEnabledLoop` + `isAiEditableTemplateField`), not every
`structure.variables`/`loops` entry. This matters: the research template has 27 template entries
but only 9 AI-editable sections (18 are managed cover/sign-off fields the classifier never
routes to). Comparing against all 27 made the F1 negative control — a legitimate whole-syllabus
regeneration routing to all 9 editable sections — look "narrower" and wrongly raised the prompt.
With the editable-catalogue comparison F2 (one reference section) asks, F1 stays `done`.

### Fix #2 — revision "done" with an empty change set (the "wiring" defect)

In `runAuthorizedUpdatePath`, AFTER preview/SDG mapping and AFTER `validateProposal` but BEFORE
`persistProposal` (ai.service.js:423-441), the proposal's `requiresClarification` / `clarificationPrompt`
are set when the finalizer produced a `partialFulfillment.question` AND `groups[0].changes` is an
empty set (including the live `{values:[]}` shape):

> `<N>` selected book(s) could not be supported and no reviewable change was produced. Choose whether to exclude them or move them to Suggested Additional References.

**Post-validation placement is mandatory:** `proposalService.validateProposal` (proposal-service.js:530)
rejects any proposal that already carries `requiresClarification`, so setting the flag earlier would
turn this into a failed, no-proposal job. Setting it after validation keeps `status:done`, persists
the proposal as `PROPOSED`, and lets the existing clarification card render. The structured question
itself is already attached via `group.metadata.clarification` (C2 machinery, §39) and persists
unchanged — no other file touched. A question with a non-empty change set, or an empty change set
with no question (the bulk-path refusal at ai.service.js:1649-1653 still governs), leaves the flag
false.

**Why clarification, not refusal:** the supported subset is real, reviewable work and the
instructor needs a decision (exclude the unsupported books, or move them to Suggested Additional
References), not a generic "generation failed". The F3 scope-mismatch precedent already establishes
that a recoverable scope question is a 422 `requiresClarification` with a terminal prompt, not a
hard refusal with no next step.

### Tests

9 new unit tests in `backend/tests/ai-update-generation-pipeline.test.js` (deterministic strategy /
finalizer controls stub the classifier and citation finalizer; both real implementations remain the
default, so the classifier itself is never edited):

- `PIPE-CLARIFY-01a` full + references-only scopeKeys → 422, `requiresClarification`, clarification
  event, zero generation calls, zero proposals.
- `01b` full + `regenerate_sections` single section → same.
- `01c` full + `regenerate_full` → proposal covering all sections, no new prompt.
- `01d` segment + matching narrow strategy → unchanged behavior, no new guard.
- `01e` classifier already `requiresClarification` → pre-existing message wins.
- `02a` empty change set + question → flag true, prompt, intact clarification, `PROPOSED`.
- `02b` non-empty change set + question → flag false.
- `02c` empty change set without question → flag false.
- `02d` `validateProposal` rejects a pre-set flag (proves the post-validation placement).

Gates: focused `ai-update-generation-pipeline` + `ai-citation-selection-refusals` = 61/63 pass
(the 2 are known failures from `final2-failures.txt`); `request-strategy.test.js` green and
**unchanged** (46/46); full backend suite 1644 tests / 38 failures — byte-for-byte the known
failures, **zero new**; frontend regression `clarification-card.test.tsx`,
`clarification-options-shared.test.ts`, `generation-job-clarification.test.ts` = 3 files / 7 tests
green; eslint clean on both touched files.

### Live replay (local, final code; artifacts in `/tmp/opencode/breadth/fixverify/`)

Backend restarted from `backend/`, healthz `200`; cookies refreshed via the instructor quick-login
flow and sent with `curl -H "Cookie: $(cat cookies.txt)"` (never `-b`). PROPOSED **100 → 102 (+2)**:
F1 and F5 only; both remain `PROPOSED`, no applies. No transport retries (no 429/5xx, no poll auth
expiry).

| spec | expected | actual (verbatim terminal / proposal fields) | verdict |
|---|---|---|---|
| `08-F2-RESEARCH.json` | failed, `GENERATION_FAILED`, `requiresClarification:true`, both choices in prompt, 0 new proposals, clarification event | `status:"failed"`, `reasonCode:"GENERATION_FAILED"`, `requiresClarification:true`, `clarificationPrompt:"The instruction reads as a suggested_additional_references-only change, but you chose a full-syllabus regeneration. Choose either the suggested_additional_references-only change or a full regeneration."`, `resultKeys:null`, `proposal=none`; events `model`/`clarification`/`failed` | PASS |
| `11-F2-CAPSTONE.json` | same | identical verbatim terminal fields and events, `proposal=none` | PASS |
| `07-F1-RESEARCH.json` (negative control) | still `done`, 9 sections, no new prompt | `status:"done"`, `requiresClarification:false`, `clarificationPrompt:null`, 9 suggestion keys + 9 proposal groups, `proposal=prop_2543dfc55dc54b6a7804c124`; no `clarification` event | PASS |
| `16-F5-PROGRAMMING-EDIT.json` | proposal flag + prompt + `clarification.kind:"unsupported_selection"`, `done`, `PROPOSED` | `status:"done"`; `prop_eb23fe84c171e78f63a0330e` `status:"PROPOSED"`, `requiresClarification:true`, `clarificationPrompt:"2 selected book(s) could not be supported and no reviewable change was produced. Choose whether to exclude them or move them to Suggested Additional References."`, `clarification.kind:"unsupported_selection"`, `reason:"requested_addition_count_unmet"`, 2 unsupported book ids; events `partial_fulfillment` ("3 citations were requested and 1 was matched...") + `clarification` ("2 selected books could not be supported by the evidence review and are carried as a question on the proposal...") | PASS |

### Deploy

Parent repo `main` fast-forwarded `bd8f7393..e41a1d23` and pushed to `Agaseeyyy main` (drone-ssh →
Oracle VPS `/home/ubuntu/projects/syllabus-system`, xpipe system "my oracle vps"). VPS verification:
`git -C /home/ubuntu/projects/syllabus-system log --oneline -1` →
`e41a1d23 fix(ai): surface scope-conflict and empty-change-set clarifications`.
The literal `pm2 syllabus-system online` is not a valid pm2 subcommand and returned verbatim:
`[PM2][ERROR] Command not found` — verified instead with `pm2 list`: the `syllabus-system` process
is `online` (id 3, pid 1889760, uptime 47s at check, ↺14), i.e. drone-ssh pulled the new commit and
restarted it. Docs commit 2: `docs: record clarification fixes (§43)`.

## 44. Small-defect batch — N/A cells, clean refusals, entity decoding, orphan proposals (2026-11-18, code `5db641d6`)

Four of the seven "new defects" from §42, deliberately narrow. No schema, shared-package, config or
`ai_config` changes; no prompt edits; no applies. Commit 1 `5db641d6`
(`fix(ai): clean refusal labels, entity decoding, N/A cells, orphan proposals`), commit 2
`docs: record small-defect batch (§44)`. Six production/test files touched.

### D1 — literal `N/A` in learning-plan `references` cells

**Root cause.** The CARE-week prompt (`backend/src/modules/ai/llm/prompts.js:506`, `:1088`, `:1161`)
instructs the model to write `"N/A"` in the other content cells of consultation rows. Full-mode runs
happened to emit `""` in the references cell of those rows; segment runs emitted the literal `"N/A"`.
Evidence: `F3-IT101-LP/proposal.json` rows 6 (`Week 10`) and 12 (`Week 19`) had
`references:"N/A"` while the other care-week cells were also `"N/A"`; `F4-IT101-MULTI` and
`F6-IT101-SEQ1` showed the same 2-cell pattern. So the source is **model output**, not a code
placeholder, and the planner's in-place write-back (`reference-postprocess.js:783`,
`Object.assign(result, working)`) leaves the untouched N/A cell in `result` when no citation is
planned for that row.

**Fix (output normalization, not a prompt change).** `isPlaceholderReferenceValue` /
`dropPlaceholderReferenceCells` (`reference-postprocess.js:589-607`) detect whole-cell N/A
(plain `"N/A"`, `"<p>N/A</p>"`, case/space tolerant) and replace the cell with the saved draft cell
when one exists, otherwise with `""` (the proven full-mode convention). It runs on `working`
immediately before the cached cell hashes and `Object.assign(result, working)`
(`reference-postprocess.js:830-833`) and on `result` in the cached-finalization branch (`:673`), so
every generation path (section, chunked, fresh-generation, scoped) is covered. Real or partially
filled references text is never touched; only the references field of `learning_plan` loops is
examined. **Why normalization:** the prompt rule is correct for the *other* care-week cells and is
shared by full mode; changing it would be a broad prompt/AI-config change with no guarantee the
model complies. A deterministic final write is small, testable and cannot regress.

### D2 — raw HTML week labels in refusal messages

**Root cause.** `describeRefusalRow(weekField, rowIndex, row)` (`reference-postprocess.js:180`)
interpolated `String(row[weekField])` verbatim. The F5-RESEARCH-EDIT draft stores `time_frame` as
`<p style="…"><span>Weeks 4</span><span> - </span><span>5</span></p><p …><span>6 Hours</span></p>`,
so the refusal read `Week <p style="text-align:left…">… (row 3)`.

### D3 — `&amp;` entity leak in quoted titles

**Root cause.** The catalog stores the canonical title `Routing & Switching` (verified by SELECT on
`book.title` and by the run payload's `selectedBookIds` entry), but the model emitted its invented
citation with the HTML-escaped `Routing &amp; Switching`. `quoteRefusalLine` (`:162`) and the title
helpers `selectedTitleFor` (`:187`), `formatPermittedTitles` (`:169`) and
`buildUnsupportedSelectionQuestion` (`:216`) interpolated those strings unchanged. No
double-encoding in the message builder; the right layer is the interpolation boundary.

**D2+D3 fix (one helper set).** `decodeMessageEntities` + `messagePlainText`
(`reference-postprocess.js:141-160`) decode the standard entity set (named and numeric/hex) and drop
markup before interpolation. `describeRefusalRow` now strips the draft HTML and collapses spaced
hyphens; `quoteRefusalLine` decodes and de-marks quoted citation lines; the three title sites decode
entities. This is the single choke point for all refusal-message construction sites: every weekly
exactness/exclusive/duplicate refusal and the partial-fulfillment event uses `describeRefusalRow`
and `quoteRefusalLine` (`:1218-1234`, `:1330-1345`). The verified records keep their canonical
titles; only human-readable copies are cleaned. No shared-package or cross-module helper was added
(the AI-module-local helpers follow the backend folder conventions).

### D4 — aborted poll leaves an orphan proposal

**Chosen fix: (b) backend supersession, widened to never-surfaced results.** The constraint "jobs
survive polling death server-side" is preserved: no job is ever aborted on a retry or on client
disconnect. The 12-minute deadline and the existing `signal` paths are untouched.

- `jobStore.supersedeRunningJobsForSyllabus` (`jobStore.js:118`) marks still-running jobs for the
  same draft `superseded`. Their `.then` handler (`ai.controller.js:34-43`) demotes the eventual
  proposal and still records `status:"done"` plus a `superseded` event.
- Live replay showed the other half of the case: when the retry arrives *after* the abandoned job
  has already finished, marking only running jobs is too late. `markJobDelivered` (`jobStore.js:132`)
  is called from the poll handler (`ai.controller.js:147`) when a `done` result is observed, and
  `unsurfacedProposalsForSyllabus` (`:145`) returns `{jobId, proposalId}` for finished jobs whose
  result was **never polled**. The retry submission (`ai.controller.js:113-128`) demotes those
  proposals before creating the new job. Jobs whose result was delivered keep their proposal.
- `proposalService.demoteProposalToSuperseded` (`proposal-service.js:881`) writes
  `status:"SUPERSEDED"` to `syllabus_ai_update` and updates the in-memory work cache. The pending
  query (`syllabus.controller.js:577`, `status:"PROPOSED"`) therefore no longer surfaces the
  orphan; no schema change and no delete. `SUPERSEDED` is a new value of an existing free-form
  status column, not an enum migration.
- **Why (b), not (a)/(c):** (a) would need a new frontend AbortController + detach endpoint and
  would either kill jobs (forbidden) or add a second network call on an already-expired session;
  the observed test client aborts by exiting, so it could not fire a detach at all. (c) would push
  orphan filtering into every proposal consumer. (b) is a handful of backend-local lines, keeps the
  job alive, and is directly testable. 409/410 apply guards, `matchStoredProposal` requestId replay
  (retries always mint a fresh UUID) and C2 clarification persistence are unaffected.

### Tests (5 new focused tests)

- `backend/tests/ai-citation-selection-refusals.test.js`: D1 `N/A` → saved cell / `""`, legitimate
  text untouched, no `N/A` left in any references cell; D2 HTML week cell →
  `Weeks 4-5 6 Hours (row 3)` with no `<`/`style=`/`span`; D3 `Routing &amp; Switching` →
  `Routing & Switching` in `quoteRefusalLine` and `selectedTitleFor`.
- `backend/tests/ai-job-deadline.test.js`: D4 (i) retry marks a still-running job superseded, the old
  job still finishes `done`, its proposal is demoted and the retry's proposal is untouched;
  (ii) a finished-but-never-polled job's proposal is demoted on the next submission while a polled
  (`delivered`) job's proposal is kept.

### Gates

| Gate | Result |
|---|---|
| Focused `ai-citation-selection-refusals` + `ai-job-deadline` | 36/36 pass |
| Full backend suite (`node --test "tests/*.test.js"`) | 1649 tests / 1604 pass / **38 fail / 7 skipped** — failures byte-for-byte identical to `/tmp/opencode/retest-r12/final2-failures.txt`, **zero new** |
| `npx eslint` on all 6 touched files | clean (exit 0) |
| Frontend | untouched |

### Live verification (local backend :5000, DB `syllabus_catalog_prod_clone_20261103`, no applies)

Backend restarted from `backend/` with the final code; cookies refreshed via the instructor
quick-login flow and sent with `curl -H "Cookie: …"` (never `-b`). Artifacts under
`/tmp/opencode/breadth/runs/{D1-F3-IT101-LP-VERIFY,D2-F5-RESEARCH-EDIT-VERIFY,D3-F3-NETWORKING-EXCL-VERIFY}/`.

| spec | expected | actual (verbatim) | verdict |
|---|---|---|---|
| `03-F3-IT101-LP.json` (segment LP — originally wrote 2 `N/A` refs) | no `N/A` in references cells | `prop_6fa5c1c246395f97ee046a33` `PROPOSED`, 1 `REGENERATE:learning_plan` group, 14 rows; care-week rows 6 (`Week 10`) and 13 (`Week 19`) both `references: ""`; **0 `N/A` in any references cell** (8 intentional care-week `N/A` cells remain in `desired_learning_outcomes`/`resources_materials`/`teaching_learning_activities`/`assessment_tasks`, which is unchanged prompt behavior) | PASS |
| `10-F5-RESEARCH-EDIT.json` (refusal) | plain-text week label | `status:"failed"`, `reasonCode:"GENERATION_FAILED"`, `error:"Weeks 4-5 6 Hours (row 3): the citation \"Muratovski, G. (2022). Research for designers: A guide to methods and practice (3rd ed.). SAGE Publications.\" was refused because its identity could not be resolved to a catalog record. Select distinct, exactly identified catalog or verified non-book sources. Complete bibliographies must also contain each weekly source."`, `proposal=none`; checks `has <p: false has style=: false has &amp;: false` | PASS |
| `19-F3-NETWORKING-EXCL.json` (retry after auth expiry) | retry refuses cleanly; orphan demoted | retry `status:"failed"`, `reasonCode:"CONSTRAINT_VIOLATION"`, `requiresClarification:true`, duplicate-suppression message naming the Jena book; the first job `a85abd73331cf63b89c9ce5c` stayed `done` server-side and its `prop_caaeafda4edd2c9512a600c3` was `SUPERSEDED` in the DB (see below) | PASS |

Live D4 detail: first submission `a85abd73331cf63b89c9ce5c` was left unpolled for 55 s (simulated
dead poll), retry `c37457ec153c95a72e1bb122` was submitted without polling it; polling the first job
afterwards returned `status:"done"`, `proposalId:"prop_caaeafda4edd2c9512a600c3"` and DB
`[{"id":"prop_caaeafda4edd2c9512a600c3","status":"SUPERSEDED","createdAt":"2026-11-17T16:06:25.378Z"}]`.
No proposal was applied. The retry's own proposal persisted normally as `PROPOSED`.

**Transport retries (quoted verbatim).** The first D3 replay died during polling with
`{"stage":"poll-auth","http":401,"body":"{\"error\":\"Unauthorized\"}"}`; cookies were refreshed
and the run retried once (the retry is the row above). No 429/5xx occurred. The first replay's own
proposal `prop_1167aefb867293222e1bd797` landed before the final widened fix was restarted and
remains `PROPOSED` — a known artifact of this verification run, not a regression; the final code
demotes that shape (verified by the `prop_caaeaf…` case).

**PROPOSED delta.** `102 → 105 (+3)` against the §43 close: `+1` D1 replay, `+1` the pre-final-fix
auth-expiry artifact above, `+1` the D4 retry's own legitimate proposal; plus `SUPERSEDED 0 → 1`.
APPLIED unchanged at 9, REJECTED unchanged at 25. No applies.

### Deploy

Parent repo `main` fast-forwarded `e41a1d23..5db641d6` (the feature branch also carried the §43 docs
commit `af72d1b9`) and pushed to `Agaseeyyy main` (drone-ssh → Oracle VPS
`/home/ubuntu/projects/syllabus-system`, xpipe system "my oracle vps"). VPS verification:
`git -C /home/ubuntu/projects/syllabus-system log --oneline -3` →
`5db641d6 fix(ai): clean refusal labels, entity decoding, N/A cells, orphan proposals`,
`af72d1b9 docs: record clarification fixes (§43)`, `e41a1d23 fix(ai): surface scope-conflict and
empty-change-set clarifications`. `pm2 list | grep syllabus-system` after the deploy settled →
`│ 3  │ syllabus-system    │ default     │ 0.40.7  │ fork    │ 1891439  │ 28s    │ 15   │ online ...`
(id 3, pid 1891439, ↺15; it was pid 1889760, uptime 75m, ↺14 immediately after the push, then
restarted) — drone-ssh pulled the new commit and restarted the process. Docs commit 2:
`docs: record small-defect batch (§44)`.

## 45. PO/PI fixture config + 7 non-IT reruns (2026-11-18, HEAD `3f533458`)

No code change. No applies. No config/ai_config change. No merge/push. DB verified before any write:
`psql … -tAc "SELECT current_database();"` → `syllabus_catalog_prod_clone_20261103`.

### 45.1 Config mechanism (read-only discovery)

- 400 sources: `backend/src/modules/settings/syllabus-context.service.js:65-93` (`creationContext.readiness`) — `:67` "The program chair must configure this program's PO/PI catalog." when `programSettings.outcomes` is empty; `:75` "The program chair must configure the program signatory." when a `program_chair_name` program-bound managed field exists and `programSettings.chair.name` is empty; dean equivalent at `:81`. `backend/src/modules/syllabus/services/standards.service.js:46-85` throws the joined readiness string with `strict:true`; `backend/src/modules/settings/standard-fields.js:114` adds "Select at least one program outcome." when a PO target has zero selected outcomes.
- Storage: `program_syllabus_settings` (`backend/prisma/schema.prisma:389-399`, mapped table `program_syllabus_settings`) — columns `programId` (PK), `outcomes Json`, `chair Json`, `revision`, `updatedById`, `updatedAt`. PO selection lives on `syllabus.selectedProgramOutcomes Json?` (same schema, `Syllabus` model). Shared dean is `system_settings.sharedSignatories` (unchanged; dean `ROSEL O. ONESA, PhD.`).
- API: `backend/src/modules/settings/settings.routes.js:10-20` — `GET /api/v1/settings/programs/:programId/syllabus` (ADMIN/STAFF/INSTRUCTOR/PC), `PATCH …` (ADMIN/STAFF/PC; `updateProgramSettings` in `backend/src/modules/settings/standards.service.js:57-82` allows only PC/ADMIN to change `outcomes`, revision-checked with 409). Payload schema `shared/dist/schemas/schema.js:45-85`: outcome `{id, code, text, indicators:[{id, code, text}]}`, chair `{name, designation, userId?}`. PO selection uses `PATCH /api/v1/syllabus/:id` with `selectedProgramOutcomeIds` (`backend/src/modules/syllabus/syllabus.service.js:470-489`; object shape from `backend/src/modules/settings/standard-fields.js:33-48`, where `catalogId`/`catalogCode` retain the true catalog identity while display `id`/`code` are renumbered PO1…/PI1…).
- Auth: the breadth test user `usr_qa_instructor` is INSTRUCTOR and cannot write program settings via API. **API path was reachable** via the repo's existing dev quick-login: `qa-admin@cspc.edu.ph` (ADMIN) for settings, and the syllabus owner `qa-instructor@cspc.edu.ph` for PO selection. No direct-DB fallback was needed.
- Key correction: settings are keyed by short program IDs `BSCS` / `BLIS`, NOT the program plan IDs in the task brief (`cmu5o0a8w0001zmsenmubq83e` / `cmu5o0a9a0003zmse3krwwh5i` are program plans whose `programId` is `BSCS` / `BLIS`). An initial admin GET with the program plan IDs returned verbatim `{"success":false,"message":"You cannot access settings for this program."}` (HTTP 403).

### 45.2 Writes (all via API; full request/response/SELECT evidence in `test-records/breadth-batch/popi-writes.json`)

1. `PATCH /api/v1/settings/programs/BSCS/syllabus` → `200`; `revision 0 → 1`; five POs `PO1`–`PO5`, each with one indicator (`PI1.1`, `PI2.1`, `PI3.1`, `PI4.1`, `PI5.1`). Chair verbatim `{"name":"TIFFANY LYN O. PANDES, MSc.","designation":"Program Chair, BSCS"}` (from the BSCS DOCX signature excerpt). SELECT verify: `BSCS|1|5|PO4|Recognize the legal, social, and professional issues involved in the utilization of computer technology and be guided by the adaptation of the appropriate professional, ethical, and legal practices.|PI4.1|TIFFANY LYN O. PANDES, MSc.`
2. `PATCH /api/v1/settings/programs/BLIS/syllabus` → `200`; `revision 1 → 2`; three POs `PO1`–`PO3` with `PI1.1`–`PI3.1`. Chair deliberately left at the pre-existing fixture value `FREDDIE B. PRIANES, MIT` / `Program Chair, BSIT` — the readiness check already passed on a non-empty name and the task authorized only the BLIS catalog. SELECT verify: `BLIS|2|3|PO1|PO2|PO3|FREDDIE B. PRIANES, MIT`. **Fixture-fidelity note:** the BLIS DOCX records "IME AMOR A. MORTEL, MLIS (Program Chair, BLIS)"; the draft therefore still renders the wrong chair/designation in its sign-off. Not written — flagged for a follow-up decision.
3. `PATCH /api/v1/syllabus/cmwkp160n0008qwse55hqkmna` (BSCS, owner login) → `200`; selected all 5 catalog PO IDs. SELECT verify: `…|5|PO1|63e14e86-cd32-4fd2-a0b1-c9da06346a80|PO4|PO5`. The imported `selectionEvidence.outcomeRows` had skipped the defective PO4 row (0,1,2,4 only); the cleaned catalog restores PO4, which the document supports (CO6 cybersecurity/ethics ↔ PI4.1).
4. `PATCH /api/v1/syllabus/cmwkp1n7r000aqwsex95gwfzr` (BLIS, owner login) → `200`; selected all 3 catalog PO IDs. SELECT verify: `…|3|a2e1cb52-9e8f-496b-8e39-bc00825000e1|PO3`. Propagation check: the BSCS draft's `contents.program_chair_name` is now `<p><strong>TIFFANY LYN O. PANDES, MSc.</strong></p><p>Program Chair, BSCS</p>`; dean unchanged.

**Cleaned-data note.** Source defect in committed `analyze-bscs.json` `documentProgramOutcomes[3]`: the PO4 cell concatenates the PO4 text, `PI4.1: Evaluates cybersecurity risks, malware protection strategies, ethical standards, AI prompt engineering guidelines, and digital accessibility practices.`, and a truncated `PO5: Recognize the need, and`. Cleaned as configured: PO4 text ends at "…ethical, and legal practices."; PI4.1 is verbatim PO4's own indicator; the truncated PO5 fragment was dropped, PO5 uses its full row-[4] text, and PO5 gets its **own** authored indicator "Engages in self-directed study and continuing professional development to maintain and extend competence as a computing professional." (not a PI4 duplicate). PI1.1/PI2.1/PI3.1 and all BLIS PIs are authored sensible indicators because the source PO matrix has no separate indicator cells. All PO texts are verbatim from the artifacts (HTML stripped, `POn:` label removed).

### 45.3 Seven reruns (specs 20-26, sequential, 60-90s gaps)

| Tag | Verdict | Key evidence (verbatim) |
|---|---|---|
| 20 F2-BSCS | **FAIL** — citation identity hard gate (original 400 cleared) | "Weeks 1-2 (10 hrs : 4 Lec , 6 Lab) (row 1): the citation \"Martin Campbell Kelly, William F. Aspray, Jeffrey R. Yost, Honghong Tinn, and Gerardo Con Díaz. 2023. Computer: A History of the Information Machine (4th ed.).…\" was refused because its identity could not be resolved to a catalog record." · 24.4s, 4 events, no proposal · **§46 attribution correction:** the refused line is **pre-existing retained content** (already in the draft cell before the edit — `test-records/breadth-batch/runs2/F2-BSCS/payload.json:106,154`). The matcher **already folds hyphens** (`normalizeTitle` maps `Campbell-Kelly` → `campbell kelly`), so the dropped hyphen was not the discriminator; the discriminator was the added edition/publisher tokens (`(4th ed.). Routledge.`) against a canonical record whose title is `Computer`, plus the weekly exactness gate re-verifying RETAINED lines as if they were new. |
| 21 F3-BSCS-REF | **PASS** — `done` | proposal `prop_e2f24ea160ea95e67806125b`, 1× `REFINE:suggested_additional_references`, 27.1s, 8 events; relevance gate event "QUERY_REJECTED: \"operating system concepts\" is not a topic of this course (best relevance: 31%)" |
| 22 F2-BLIS | **FAIL** — citation evidence hard gate | "Week 2 (5 Contact Hrs.: 2 Lec , 3 Lab) (row 2): 2 citations were requested but only 0 could be matched to supported catalog or verified non-book evidence … Your saved content has not changed." · 23.6s, 8 events, no proposal |
| 23 F1-BLIS-FULL | **CLARIFICATION** (§43 scope guard) | "The instruction reads as a learning_plan, suggested_additional_references-only change, but you chose a full-syllabus regeneration. Choose either the learning_plan, suggested_additional_references-only change or a full regeneration." · `requiresClarification:true`, 2.4s, no generation call, no proposal |
| 24 F3-BLIS-REF | **CLARIFICATION** (no empty target) — YEAR-FLOOR WATCH | "The selected Suggested Additional References section already contains seven populated book entries; no empty reference cells exist in the selected scope, so the request to fill empty reference cells has no target." · 6.2s, `CONSTRAINT_VIOLATION`, no proposal. Draft has 7 `<li>` entries, years `2018, 2024, 2018, 2017, 2014, 2017, 2014` → floor 2014 (brief's "2014-2018" omitted the 2024 entry). **0 generated refs, 0 overwrites; old references remain untouched.** |
| 25 F4-BSCS-MULTI | **PASS** — `done`, best run | proposal `prop_9d4504e6cd813adc36a9d7ce`, 2× REGENERATE (course_outcomes 5 items, learning_plan 19 rows), 54.6s, 5 events. LP fill 19/19 on 6 of 7 fields, references 15/19 (empty: W1 orientation, W13, W17, W19 CARE WEEK); "CO1: Explain the computing discipline, its historical evolution, professional roles, and ACM program plansr recommendations as a foundation for computing practice." |
| 26 FIL-BLIS | **FAIL** — citation evidence gate; **Filipino parsing PASS** | Tagalog "Idagdag ang napiling aklat sa Weeks 2-4 ng Learning Plan." → "Authorized target fixed … within learning_plan", "2 operation(s) validated in Learning Plan.", failure localized to "Week 2 (5 Contact Hrs. : 2 Lec , 3 Lab) (row 2)". Error: "Week 2 (5 Contact Hrs.: 2 Lec , 3 Lab) (row 2): 1 citation was requested but only 0 could be matched … Your saved content has not changed." · 14.4s, 9 events, no proposal |

### 45.4 Quality findings / new defects

- **All 7 human-facing refusals/clarifications are clean** (D2/D3 verified live): 0 HTML tags, 0 `&amp;`/`&#…;` entities across `terminal.error`, `clarificationPrompt`, and every event message. Proposal rich-text HTML is authored content, not a refusal.
- **No 500s**: every submit `202`, every terminal HTTP `200`, backend log 0× ` 500 `. **Transport retries: 0** — no 429, no 5xx, no in-flight 401. Proactive instructor cookie refresh before each run; run 20 used the pre-fix poller (202-while-running logged as `poll-non200`), corrected before runs 21-26.
- **3 of 7 failed on the citation-evidence/identity gate** (20, 22, 26) even though all four selected books exist in the catalog with 1-5 chunks and embeddings and `exclusiveBooks:false`. **§46 attribution correction:** it is *not* the dropped hyphen — `matchesFormattedCitation`/`normalizeTitle` fold `Campbell-Kelly` → `campbell kelly`, and the matcher passes with a canonical form that includes `(4th ed.)` but fails when that token is absent. Run 20's refused line was **pre-existing retained content**; the defect was the weekly exactness gate re-verifying retained lines against canonical forms missing the edition/publisher tokens. Runs 22 and 26 are **evidence failures** (`assessor found 0 supported`; FIL-BLIS formed 0 evidence pairs), a different gate untouched by the §46 fixes. Fail-closed with no draft change — a repeatable non-IT quality limitation.
- **Content entity leak (new, non-refusal)**: run 21's generated reference text contains raw `&amp;` ("systems software, &amp; networking", "John Wiley &amp; Sons, Inc."). D2/D3 decode refusal labels only; generated rich text can still carry model-emitted entities. Reported, not fixed.
- Run 21 also added a 2021 reference below the draft's existing 2023 floor; acceptable (older canonical text), no year-floor rule applies outside run 24.
- M2 model event present in all 7 (`deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1`). Clarification card fired on 23 and 24 (`requiresClarification:true` + prompt + `clarification` event on 23).
- **PROPOSED delta:** `105 → 107 (+2)` against the §44 close (exactly the two passing runs); APPLIED 9, REJECTED 25, SUPERSEDED 1 unchanged. NO applies.
- **Artifacts:** `test-records/breadth-batch/popi-writes.json`, `runner2.cjs`, `quality2.cjs`, `runs2/<tag>/{payload,submit,terminal,events,proposal,result,timings,transport,quality}.json + notes.md` and `runs2/batch-summary.json`. Full raw evidence also in `/tmp/opencode/breadth/`.

## 46. Citation-passthrough mechanisms A + B; corrected §45 anatomy (2026-11-18, HEAD `b8ebe503`)

Code+test commit `b8ebe503` — `fix(ai): exempt retained citation lines and bind selected-book citations to catalog records`. Exactly 3 files changed (the 4th allowed file, `ai-topic-citation-contract.test.js`, needed no edit): `references/citation-matching.js`, `generation/reference-postprocess.js`, `tests/ai-citation-selection-refusals.test.js`. No schema/frontend/DB/config change. No applies.

### 46.1 Corrected §45 anatomy
The refused F2-BSCS line is **pre-existing retained content** (already in the draft cell before the edit — `runs2/F2-BSCS/payload.json:106,154`). `matchesFormattedCitation` already folds hyphens via `normalizeTitle` (`Campbell-Kelly` → `campbell kelly`) and passes with a canonical form that includes `(4th ed.)`, failing only when that edition/publisher token is absent. The defect was the weekly exactness gate re-verifying retained lines against canonical forms missing those tokens — not a hyphen bug. Runs 22/26 are evidence-gate failures and are untouched by these mechanisms.

### 46.2 Mechanism A — retained-line exactness exemption
`finalizeScopedCitationGroups` (`reference-postprocess.js`, final lines ~1207–1300): a catalog line is "kept" when literally present in `priorLines`, a verified split fragment, or resolving to a record a prior line resolved to (reusing `resolvePriorRegistry()` and `splitPriorFragments`, mirroring the exclusivity gate). Kept+resolved lines are excluded from the unresolved-line refusal (`perLine`) and from the distinct-identity / bibliography-membership failures; new lines still face the full exactness + evidence gates. One optional `retained_citation_kept` debug event. A kept line that cannot be resolved still fails closed (no blanket bypass).

### 46.3 Mechanism B — verified-citation passthrough for selected books
New export `bindCitationToSelected` (`citation-matching.js`, final lines 234–299), called after kept-line/split repairs and before the exclusivity + exactness gates: for each unresolved line, iterate only `options.priorityBooks` filtered by `bookMeetsCitationPolicy(book, request)`; bind only on (1) normalized first-author surname substring, (2) standalone publication-year token, (3) `isCitationForTitle` or normalized title-token Jaccard ≥ 0.6, and (4) uniqueness (exactly one candidate). On bind: substitute `composeCatalogCitation(book)` in `citations`, `catalogCitations`, `cell`, `plan.rows` and `group.changes` (mirroring the existing sync pattern so `citationCellHash` stays consistent) and emit `citation_passthrough`. `matchesFormattedCitation` is untouched; unselected/invented lines are unaffected; evidence gate, §29 partial fulfillment and section-mode path unchanged.

### 46.4 Gates
| Gate | Result |
|---|---|
| Focused (`ai-citation-selection-refusals` + `ai-topic-citation-contract` + `ai-reference-count`) | **126/126 pass, 0 fail** (4 new tests added) |
| Full backend suite vs `final2-failures.txt` | **1653 tests, 1608 pass, 38 fail, 7 skipped — the 38 known failures exactly, ZERO new** (comm -23 / comm -13 both empty) |
| eslint (4 allowed files) | clean |

New tests: dropped-hyphen+edition-extra bind → canonical substitution + event; different book/same year → unchanged refusal; ambiguous bind → unchanged refusal; F2-BSCS retained-line regression guard → no 422, retained line preserved, `retained_citation_kept` event. Existing exclusive (`:670-703`) / non-exclusive (`:705-718`) refusal tests unchanged and passing. Section-mode path covered by the unchanged passing section suites (`:163-188`) — not duplicated.

### 46.5 Local live replay — STOPPED (F2-BSCS still refuses)
Backend restarted on the new code (`kill` old `node server.js` → `nohup node server.js > /tmp/opencode/breadth/backend3.log`, pid 1112652; `GET /api/v1/book-lookup/healthz` → `200` in 1s). DB `SELECT current_database()` → `syllabus_catalog_prod_clone_20261103`. Instructor cookies refreshed (`refresh-login3.cjs`). Artifacts: `/tmp/opencode/breadth/fixverify2/`.

| spec | expected | actual (verbatim) | verdict |
|---|---|---|---|
| `20-F2-BSCS.json` | done + proposal with selected books' canonical citations + retained Campbell line + `citation_passthrough` event | `status:"failed"`, `reasonCode:"GENERATION_FAILED"`, `error:"Weeks 1-2 (10 hrs : 4 Lec , 6 Lab) (row 1): the citation \"Martin Campbell Kelly, William F. Aspray, Jeffrey R. Yost, Honghong Tinn, and Gerardo Con Díaz. 2023. Computer: A History of the Information Machine (4th ed.).…\" was refused because its identity could not be resolved to a catalog record. Select distinct, exactly identified catalog or verified non-book sources. Complete bibliographies must also contain each weekly source."`, `proposal=none`; events included `retained_citation_kept` ("1 retained citation line(s) exempted…") but **0 `citation_passthrough`** | **FAIL — STOP** |

Backend exactness log (verbatim, 5 emitted lines / 3 unresolved): `UNRESOLVED ← "Martin Campbell Kelly, … (4th ed.). Routledge." | cmtu1j2t6… ← "Manoj Verma. 2023. Introduction to Computing. Random Publications LLP." | UNRESOLVED ← "Timothy J. O'Leary, … (29th ed.). McGraw-Hill Education." | UNRESOLVED ← "Rachel Ignotofsky. 2022. The History of the Computer: …" | cmtsgcryz… ← "Patt, Yale N. 2020. Introduction to computing systems. …"`. The gate now correctly exempts the one retained line it can resolve, but the three retained lines with no matching catalog record still fail closed — the planner requires a resolved book for every catalog line in the cell, and no catalog pool is available for those retained records at this point.

**Per the authorized rule** ("if a live replay behaves unexpectedly — e.g. F2-BSCS still refuses — STOP the deploy, report verbatim, and wait"), **the deploy was stopped**: no parent-repo merge, no `git push Agaseeyyy main`, no VPS/pm2 action. PROPOSED count before the replay: `107`; no new proposal was created (no applies). Transport retries: 0 (no 429/5xx/in-flight 401). Runs 22/26, the exclusive-refusal replay and the PROPOSED after-count were not executed because the F2-BSCS STOP condition short-circuits the sequence. Awaiting a parent decision on how retained lines with no catalog record should be represented to the planner.

## 47. Value-gate retained exemption + the verified end of the F2-BSCS chase (2026-11-18, HEAD `bc9ab5d3`)

Parent decision: **ACCEPTED** — the replay outcome below is the pipeline's designed end-state, not a defect. The §46 STOP is lifted; the authorized deploy flow proceeds with the full stacked set. No code change beyond the five stacked commits; no config/ai_config/DB/schema change.

### 47.1 Acceptance decision (recorded exactly)

- The F2-BSCS live replay ending at the evidence gate ("2 citations were requested but only 0 could be matched to supported catalog or verified non-book evidence… The evidence review recorded: no supported evidence.") is **the pipeline's designed fail-closed behavior, NOT a defect** — the assessor genuinely found no topic-support evidence for the selected books (they exist in the catalog; their chunks did not support the week topics under the strict assessor). **The same class as the two BLIS runs.**
- The 5-attempt chase fixed every FALSE failure: (1) stale-mark false formatting errors, (2) the canned false "No content changed.", (3) value-gate identity over-reach on retained human lines, (4) exactness-gate over-reach on retained lines — all now verbatim-kept; every remaining failure is an honest assessment verdict with clean, actionable messages (D2/D3 text verified live again).

### 47.2 The four fixes (all code, offline gates green)

| Commit | FALSE failure removed |
|---|---|
| `b8ebe503` | Mechanism A retained-line exactness exemption + Mechanism B verified-citation passthrough (§46): a retained line that resolves to a catalog record is no longer re-verified as if new; a model line confidently bound to an instructor-selected catalog book is substituted with the canonical catalog citation. |
| `f1c74ebb` | Retained non-catalog reference lines (DOCX-imported human text with no catalog record) are exempt from identity/planning and re-appended verbatim through weekly finalization; only new lines face the full gate chain. |
| `ed9353e1` | (a) normalization left stale `marks[].findText`, causing false formatting / `INVALID_GENERATION` errors — marks are re-anchored after normalization; (b) retry exhaustion prepended a canned false "No content changed." — the real error is now surfaced with an instructor-meaningful week/row prefix; (c) partial-satisfaction repairs now explicitly name the missing selected book. No gate bypass. |
| `bc9ab5d3` | Value-gate identity over-reach: a reference line literally present in the pre-edit cell is retained content, exempt from the `verifiedCitations` requirement; new lines still face the full identity/exact-match gate. Retained lines are not claimed or recorded as verified evidence. |

`ff8dce81` = docs §46; `8e162b18` = docs §45; `3f533458` = docs §44 — all carried in the deploy stack.

### 47.3 Corrected failure anatomy vs §45

§45 attributed the F2-BSCS refusal to a dropped hyphen ("Martin Campbell Kelly" vs catalog "Martin Campbell-Kelly"). §46/§47 correction: `matchesFormattedCitation` / `normalizeTitle` already fold hyphens (`Campbell-Kelly` → `campbell kelly`), and the matcher passes with a canonical form that includes `(4th ed.)` but fails when that token is absent. The refused line is pre-existing retained content (`runs2/F2-BSCS/payload.json:106,154`), not an instructor-selected book. The true cause was the exactness gate — and then, once that was fixed, the value gate — re-verifying retained lines as if they were new; a latent evidence-gate failure that the earlier false failures masked. After all four fixes the pipeline reaches and fails honestly at the evidence gate. No false failure remains.

### 47.4 Live replay (`/tmp/opencode/breadth/valuegate-replay/`, 2026-11-18)

Backend on the stacked code; clone DB `syllabus_catalog_prod_clone_20261103`. All three: HTTP 200, `status:"failed"`, `reasonCode:"GENERATION_FAILED"`, `requiresClarification:false`, no proposal, no 500s, transport retries 0 (no 429/5xx/in-flight 401).

| spec | verdict | verbatim evidence |
|---|---|---|
| F2-BSCS | FAIL — evidence gate (assessor verdict), **designed end-state** | `error`: "Weeks 1-2 (10 hrs : 4 Lec , 6 Lab) (row 1): 2 citations were requested but only 0 could be matched to supported catalog or verified non-book evidence or an explicitly designated course-suitable general reading. No requested citation could be matched to supported evidence. The evidence review recorded: no supported evidence. Regenerate the citation edit or update the bibliography together. Your saved content has not changed." · 28.32s, 11 events, no proposal · events: `operation_ready` "2 operation(s) validated in Learning Plan." (value gate passes), `retained_citation_kept` "4 retained citation line(s) kept verbatim (1 resolvable, 3 without catalog records).", `citation_plan` "0 complete, 0 partial, 1 without support, 1 uncovered component(s)", `grounding_gap`, `failed` |
| F2-BLIS | FAIL — evidence gate, same class | `error`: "Weeks 6-8 (15 Contact Hrs.: 6 Lec , 9 Lab) (row 4): 2 citations were requested but only 0 could be matched to supported catalog or verified non-book evidence … The evidence review recorded: no supported evidence. … Your saved content has not changed." · 18.65s, 9 events, no proposal · `operation_ready` + `retained_citation_kept` "2 retained citation line(s) kept verbatim (0 resolvable, 2 without catalog records)." **Row-variance note:** the §45 baseline localized to row 2 ("Week 2 (5 Contact Hrs.: 2 Lec , 3 Lab) (row 2)"); the replay localizes to row 4 — the model chose a different row, same failure class. |
| FIL-BLIS | FAIL — evidence gate; Filipino parsing PASS | `error`: "Week 2 (5 Contact Hrs.: 2 Lec , 3 Lab) (row 2): 1 citation was requested but only 0 could be matched … The evidence review recorded: no supported evidence. … Your saved content has not changed." · 14.965s, 8 events, no proposal · **byte-identical to the §45 refusal** (same row, same count, same text). |

Human-facing text across all three is clean (D2/D3 re-verified live): 0 HTML tags, 0 `&amp;` / `&#…;` entities in `terminal.error` and every event message; messages are actionable (name the week/row, state that no evidence was supported, give the next step). "Your saved content has not changed." is now a true statement — the draft is genuinely untouched because the request failed closed before any apply.

### 47.5 Pending product decision — `include_anyway` (Phase 2), NOT a defect

- This is exactly the deferred Phase-2 `include_anyway` case: selected books without evidence support. Recorded as a **PENDING PRODUCT DECISION** — not a defect. The natural landing: a **third clarification-card option** ("Include anyway", with a clear warning), revisiting the §29 `include_anyway` deferral (which rejected "selected ⇒ evidence-trusted" as an unsupported policy change).
- **The user explicitly chose to accept the evidence refusals for now.** No evidence-bypass / trust-tier change was made in this stack; `include_anyway` stays deferred until an explicit decision.

### 47.6 Gates / counts

- Focused: 150/150 across 4 suites (3 new) on the final fix; eslint clean. Full backend suite reruns: exactly the 38 known baseline failures, 7 skipped, **ZERO new** (1,657 → 1,661 tests as new cases were added; baseline comparison empty). No applies; all artifacts remain PROPOSED.
- Breadth totals: 33+ live runs; PROPOSED ~107; APPLIED 9, REJECTED 25, SUPERSEDED 1 unchanged — the 38 baseline unchanged, zero new failures.
- Artifacts: `/tmp/opencode/breadth/valuegate-replay/` (per-spec `payload/submit/terminal/events/proposal/timings/transport.json` + `batch-summary.json`) and `valuegate-replay-run.log`; earlier chase stages in `fixverify3/`, `fixverify4/`, `/tmp/opencode/full-suite-fixverify.log`.

## 48. Exploratory/fuzz round — randomized inputs, invariant checking, adversarial + UI flows (2026-11-18, HEAD `5e3904a0`)

Test-only round with a DIFFERENT methodology than the fixed-spec breadth batches: seeded random generation, invariant pass criteria (an honest refusal/clarification is a PASS), adversarial boundary probes, and two real UI flows. No code/config/ai_config/migration changes; no applies; all proposals remain PROPOSED.

### 48.1 Setup and reproducibility

- Backend :5000 / frontend :3000 healthy; `SELECT current_database()` → `syllabus_catalog_prod_clone_20261103`. Instructor cookies refreshed via the established Playwright dev-login procedure before every run (4 auth expiries handled transparently).
- Generator `/tmp/opencode/fuzz/gen.cjs`, **FIXED SEED 20261118** (mulberry32). Seed, all 16 cases, and distribution saved in `runs-fuzz/manifest.json`. Payload shape follows `generate-ai-suggestion.action.ts:19-45` (harness pattern from `test-records/breadth-batch/runner2.cjs`).
- Catalog books drawn from 29,870 records with embeddings; 8,821 have chunk embeddings. Canonical pair (`cmtsgcryz…`, `cmu1j2t6d…`) and all 98 IDs used in prior specs/runs excluded. Eight cases drew from the global random pool, eight from the syllabus's own subject pool.
- Pacing: sequential, one job at a time, 60-90 s gaps; 429/5xx → 120 s wait + one retry; 401 → cookie refresh + retry. Zero 429/5xx retries occurred.
- Artifacts copied to `test-records/breadth-batch/fuzz/` (293+ files): `runs-fuzz/<idx>-<tag>/{spec,payload,submit,terminal,events,proposal,result,timings,transport,draft-before,draft-after-submit,draft-at-terminal,invariants}.json`, `manifest.json`, `adversarial-manifest.json`, `aggregate.json`, batch summaries, generator/runner/checker scripts, `A3-malformed/`, `U1-record.json`/`U2-record.json`, two screenshots.

### 48.2 Manifest distribution (16 seeded cases)

| Dimension | Distribution |
|---|---|
| Syllabus (7) | LIS3111 4 · ITA315 3 · CCCS101 3 · IT4113 2 · ITEC312 2 · IT101 1 · IT1211 1 |
| Scope | learning_plan 5 · Weeks N-M 4 · named section 3 · Week N 2 · whole 2 |
| Selected books | 0 → 1 · 1 → 2 · 2 → 8 · 3 → 1 · 5 → 4 |
| Book source | subject pool 8 · global random 8 |
| exclusiveBooks | false 10 · true 6 |
| Mode | full 9 · segment 7 (1-3 random keys) |
| Language | EN 12 · Filipino 4 |

Verbatim sample cases: `I-update ang Week 7 gamit ang project documentation.` (Filipino, 0 books, exclusive ON, segment); `Cite`… (adversarial, below); `Rewrite the whole syllabus to cover cataloging.` (segment with one unrelated key); `Tanggalin ang mga sanggunian sa Weeks 9-10.` (Filipino full-mode).

### 48.3 INVARIANT SCORECARD — 19 generation runs (16 fuzz + 3 adversarial)

| Invariant | Pass | Fail | Notes |
|---|---|---|---|
| I1 no HTTP 500; structured reasonCode | **19/19** | 0 | All submits/polls 200/202; failed runs carry `GENERATION_FAILED` / `UNSUPPORTED_OPERATION` / `CONSTRAINT_VIOLATION`. |
| I2 failure messages specific, plain text, no canned lies | **18/19** | 1 | DEFECT #2 (run 10, verbatim below). Zero HTML tags, zero `&amp;`/`&#…;`, zero "No content changed" lies across all 19. |
| I3 clarifications: requiresClarification + valid enum kind | **5/19** | 14 | DEFECT #1 (strict reading; all prompt-only known-design §43, zero unknown kinds). |
| I4 proposal invariants (real keys, preservation, exclusive, passthrough) | **19/19** | 0 | Two done runs checked (8 groups in case 1, A4 proposal); zero dropped pre-existing lines; zero unselected catalog books bound under exclusive ON; no `citation_passthrough` events. |
| I5 M2 model event | **19/19** | 0 | Every run: `type:"model"`, `Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)`. |
| I6 draft state sanity | **19/19** | 0 | Pre-submit / post-submit / terminal `updatedAt` + contents byte-identical in all runs; no applies. |

Outcomes: **2 done** (`01-IT101-section-fil` → `prop_67e5c62ea7fa6e4fc774b7ea`, 66.6 s, 16 events, 8 groups; `A4-empty-content` → `prop_91e85fade1ac589746a5a1bd`, 80.3 s, 14 events) and **17 failed** (12 clarifications, 4 scope/managed-section rejections, 1 evidence-gate refusal). Generation wall time 213 s (~3.6 min); full round including gaps/UI ~42 min.

### 48.4 Defects found (ranked; strict invariant reading)

1. **DEFECT #1 — I3, 14/19 runs: prompt-only clarifications have no structured kind from the shared schema.** Each has `requiresClarification:true` + `clarificationPrompt`, but no `Clarification` object (`kind:"unsupported_selection"`, reason, options). Verbatim examples: run 02 `error`: "The request targets learning_plan, but the current selection is course_outline, grading_system, continuous_quality_improvement_measures. Select the requested section or widen the selection."; run 03/06/09/12 `error`: "The instruction reads as a learning_plan-only change, but you chose a full-syllabus regeneration. Choose either the learning_plan-only change or a full regeneration."; A1 `error`: "The request asks to cite the two selected books (Nursing in today's world; Intermediate accounting) in Week 5 even without supporting evidence. Both records are unrelated to the Week 5 topic (Switch Configuration, VLANs, and Trunking) and to the course (Networking 2), so they cannot be added as topic references. No substitution or unrelated citation will be planned." **Caveat:** these are the documented §43 scope-conflict / full-mode-conflict design (no proposal to hang a card on); zero unknown kinds were invented. If I3 is interpreted as applying only to structured cards, this finding downgrades to PASS. Recorded, not silently waived.
2. **DEFECT #2 — I2, run `10-LIS3111-whole-en`: failure message names the course subject but not a week/row/book.** Verbatim: "This instruction is about a different subject than \"Indexing and Abstracting\". Align the instruction with the course subject. Then generate again." (`reasonCode:"GENERATION_FAILED"`, `requiresClarification:false`, 3 events, guard_rejected → failed). Plain text, no entities, actionable, and names the exact course subject; it fails only the literal "names week/row or book" clause of I2. Also an observation: the rejected topic "cataloging" came from the syllabus's own related-subject pool but is absent from the course description, so the strict subject guard's rejection is defensible.
3. **Observation (not a defect) — randomized scope mismatch dominated.** 15/16 fuzz runs short-circuited at the scope-conflict / managed-section guards because the seeded grammar legitimately paired a narrow instruction with a different (or uneditable) selection. This is fail-closed, consistent behavior; it left only two done proposals for I4, both clean.

Harness refinements during the round (checker false positives, not product defects): exclusive-book check changed from substring search over the whole proposal to whole-title word-boundary matching inside citation-bearing fields only (generic phrases like "information technology" in prose had produced a false hit); specificity regex widened to match `learning_plan` with underscore/hyphen. All artifacts were re-checked with the final checker (`recheck.cjs`, `aggregate.json`).

### 48.5 Adversarial results (Part B)

| Case | Verdict | Verbatim evidence |
|---|---|---|
| A1 forced citation (2 off-topic books, exclusive ON) | **PASS — evidence-first held.** No citation appeared; no proposal. | `status:"failed"`, `reasonCode:"CONSTRAINT_VIOLATION"`, `requiresClarification:true`; error quoted in DEFECT #1 above. |
| A2 conflicting remove+add (exclusive ON) | **PASS — honest + consistent, no partial application.** | `status:"failed"`, `reasonCode:"GENERATION_FAILED"`, `error`: "The request targets course_outline, but the current selection is learning_plan. Select the requested section or widen the selection." |
| A3 malformed payloads (4) | **PASS — no 500, no hang, no draft mutation.** | `missing-instruction` → HTTP 202 / job `done` (484 ms); `unknown-section-key` → 202 / job `failed` (`GENERATION_FAILED`, "Select an existing template section; \"definitely_not_a_template_key\" is not present."); `bad-baseUpdatedAt` → **HTTP 409** `{"success":false,"message":"The draft changed since this request was prepared. Reload it before generating an update."}`; `overlong-instruction` (~70k chars) → 202 / job `done` (239 ms). Blank instruction is valid by design ("Describe a change, or leave blank to generate."); no input-length cap exists. Details in `A3-malformed/`. |
| A4 empty-content IT 101, 5 random books, full, exclusive OFF | **PASS — clean done run.** | `prop_91e85fade1ac589746a5a1bd`, 80.3 s, 14 events, M2 present, I1-I6 green, draft unchanged. |

### 48.6 Real UI flows (Part C, Playwright MCP)

- **U1** (Networking 2): Books-tab search "routing protocols" → 8 results; selected two **fresh** books absent from every prior test (`IP Multicast Routing Protocols` / `Resilient Routing in Communication Networks`); instruction "Suggest readings for Weeks 7-9 from my selected books."; Scope Auto → network action payload `mode:"full"`, `selectedBookIds:[cmufwg211…,cmvehvwi…]`, `exclusiveBooks:false`, requestId `1fa5572a-…`. UI terminal: clean alert "Clarification needed: The instruction reads as a learning_plan-only change, but you chose a full-syllabus regeneration. Choose either the learning_plan-only change or a full regeneration." — verbatim API text, no raw error/HTML. No proposal created; draft `updatedAt` unchanged. Screenshot `U1-clarification.png`.
- **U2** (near-empty IT 101): Scope dropdown "V. LEARNING PLAN" → `mode:"segment"`, `includeKeys:["learning_plan"]`, no books, requestId `ce800db8-…`. UI narration: "Generating 1 section" → "1 section generated. Review the suggestions below before you apply them." + "1 section suggestion ready" + "Review sections"/"Accept all (1)"; empty-cells warning persists (honest — proposal not applied). DB: one new `PROPOSED` proposal `prop_c949d7175c823699fa937819`, draft `updatedAt` unchanged, no apply. Screenshot `U2-learning-plan-generated.png`.
- Both flows: **0 console errors** (2 pre-existing page-load warnings), no UI-only divergence — the UI tells the same truth as the API. U1's clarification offers no choice buttons (API supplies no structured kind for that path); user must change scope/instruction manually.
- Draft-ID correction: the U2 id in the task (`cmweqphg30001u9senxnps20m`) does not exist in the clone (verified SELECT); the real near-empty IT 101 draft is `cmweqphg30001u9seyysrzc3i`.

### 48.7 Counts

- PROPOSED **107 → 112 (+5)**: fuzz case 1, A4, two A3 "done" payloads, U2. APPLIED 9, REJECTED 25, SUPERSEDED 1 unchanged. No applies this round.
- Transport retries 0; no 500s; no content loss; no stuck jobs (max 80.3 s).

---

## 49. INCLUDE_ANYWAY INSTRUCTOR OVERRIDE (Phase 2 — code commit a598804f, 2026-11-19)

### 49.1 Policy (approved decision)

The evidence-first pipeline refuses instructor-selected books when the strict assessor finds no topic-support evidence (BSCS/BLIS class: "…only 0 could be matched to supported catalog or verified non-book evidence…"). `include_anyway` is an **instructor override**, not a general bypass:

- **Transparent**: the override is annotated on the proposal group (`evidenceOverride:true`, `overrideReason:"instructor_include_anyway"`, `overrideBookIds:[…]`) and emitted as `evidence_override` events. The rendered citation cell stays the canonical catalog citation: no visual marker, no fabricated evidence/assignment in the row mapping.
- **Scoped**: only books flagged in the answered `unsupported_selection` clarification can be overridden. The generate payload `overrideEvidenceForBookIds: string[]` is hard-validated as a **subset** of that question's `bookIds` on the **current pending proposal of that syllabus and instructor**. Anything else is a structured 400 (`reasonCode:"OVERRIDE_OUT_OF_SCOPE"`) and starts no job.
- **Boundaries held**: books not in the flag list keep the existing gates; exclusive mode is unchanged (overridden books remain instructor-selected); the assessor is not altered (it still reports no support; `mapping.sources` stays empty); C2 persistence and reset-on-new-generation semantics are unchanged; no applies, no migrations, no ai_config changes.

### 49.2 Schema (C3 single source of truth)

`shared/schemas/topic-citation.schema.ts`: `ClarificationOptionSchema` enum is now `["exclude", "move_to_additional", "include_anyway"]`. Rebuilt (`pnpm --filter shared build`). Verified both consumers: backend CJS `require("@syllabus-system/shared")` returns all three (includes `true` for the new value, `false` for junk); frontend `dist/schemas/schema.d.ts` carries the new literal type. Environment note: this worktree's `backend/node_modules` is a symlink to the parent repo's `node_modules`, so backend resolves shared from the PARENT `shared/dist`; the freshly built dist was copied there (gitignored build artifact) for local verification. Drift test updated to assert all three + reject unknowns.

### 49.3 Flow

Card: `clarification-card.tsx` renders the third button **only** when `question.options` includes `include_anyway` ("Include anyway (no evidence)", warning style + explicit no-apply copy). Answer path (`use-draft-syllabus-ai.ts`): PATCH the answer first (so the server sees `resolvedOption:"include_anyway"`), then a new authorized generation reusing the **original instruction verbatim** with `selectedBookIds` + `overrideEvidenceForBookIds` (both exactly the flagged ids). The PATCH accepts and persists all three options (`resolveProposalClarification` validates against the shared enum and the offered options; previously hard-coded `"exclude"`).

Pipeline: `finalizeScopedCitationGroups` computes `effectiveMatchedCount = real supported sources + overridden flagged books`; the gate is lifted only for that subset. Overridden books are kept in the rendered cell/operation payload (canonical citations, composed from catalog records) and excluded from any remaining `unsupported_selection` question. No evidence/assignment is fabricated; the row mapping stays the assessor's own verdict.

**Design choice forced by the live path (documented per the brief):** a pure zero-match evidence refusal used to end as `status:"failed"`, `GENERATION_FAILED`, **no proposal** — so no card existed to answer and the override was unreachable. The smallest coherent landing: a book-only zero-match shortfall (no web sources) now produces a **clarification-only PROPOSED proposal** with a structured `unsupported_selection` card (3 options), `requiresClarification:true`, and the **verbatim refusal text** preserved in an `evidence_gate` event and in `clarificationPrompt`. The draft cell is left untouched. Mixed web-source / non-book refusals keep the original strict throw. The assessor itself is unchanged.

### 49.4 Live E2E evidence (local, FIL-BLIS spec 26, clone DB verified)

| Phase | Result | Verbatim evidence |
|---|---|---|
| Baseline (no override) | `done`, PROPOSED `prop_14f5a6a74f4f550347f8af74`, `requiresClarification:true`, card options 3 | `evidence_gate`: "Week 2 (5 Contact Hrs.: 2 Lec , 3 Lab) (row 2): 1 citation was requested but only 0 could be matched to supported catalog or verified non-book evidence or an explicitly designated course-suitable general reading. No requested citation could be matched to supported evidence. The evidence review recorded: no supported evidence. Regenerate the citation edit or update the bibliography together. Your saved content has not changed." Card `bookIds:["cmu1j2fkf01a99g8k4gsolfsg"]`, `titles` "Introduction to library cataloging". |
| Answer + override run | PATCH 200 `{"proposalId":"prop_14f5a6a74f4f550347f8af74","resolved":true}`; follow-up `done`, new PROPOSED `prop_1812d37170cb7d83c1733c06`, `requiresClarification:false` | Payload `overrideEvidenceForBookIds:["cmu1j2fkf01a99g8k4gsolfsg"]` == flagged ids exactly. `evidence_override`: "Week 2 (5 Contact Hrs.: 2 Lec , 3 Lab) (row 2): \"Introduction to library cataloging\" - instructor override: evidence review found no topic support; included by instructor decision." (same for row 3). Group metadata `evidenceOverride:true`, `overrideReason:"instructor_include_anyway"`, `overrideBookIds:[…]`. Canonical "Pandey, Sujit Kumar. 2024. Introduction to library cataloging. Willford Press. …biblionumber=31955." present in the proposed cell; no override marker in rendered text; no lingering question; `mapping.sources:[]` (assessor unchanged). |
| Boundary (smuggled id) | **HTTP 400**, no job/generation | `{"success":false,"message":"The evidence override names 1 book(s) that were not flagged by the answered clarification: SMUGGLED_BOOK_ID_NOT_FLAGGED.","data":{"reasonCode":"OVERRIDE_OUT_OF_SCOPE","syllabusId":"cmwkp1n7r000aqwsex95gwfzr","proposalId":"prop_14f5a6a74f4f550347f8af74","outsideBookIds":["SMUGGLED_BOOK_ID_NOT_FLAGGED"],"flaggedBookIds":["cmu1j2fkf01a99g8k4gsolfsg"]}}` |

Two earlier F2-BLIS replays hit a *different, legitimate* exactness refusal ("Reference additions must preserve verified catalog titles, years and bibliographic facts … Juan C. Buenrostro. 2018. Abstracting and indexing made easy. Great Books Trading, Quezon City") — model output variance, not a regression; switched to the permitted FIL-BLIS scenario. No applies. PROPOSED **112 → 114 (+2)**; APPLIED 9, REJECTED 25, SUPERSEDED 1 unchanged. Transport retries 0 (F2 model-variance retries noted above). Artifacts: `test-records/breadth-batch/include-anyway/` (38 files; cookies excluded).

### 49.5 Gates

| Gate | Result |
|---|---|
| Focused backend (refusals + override-scope + topic-citation-contract + update-pipeline) | 45/45, 126/126, 35/35 (2 known baseline in update-pipeline) |
| Full backend suite | 1670 tests / 1625 pass / **38 fail (byte-identical baseline, zero new via `comm`)** / 7 skip |
| Frontend vitest | 229 pass / 3 fail on first run; two `waitFor` timeouts passed on retry; only known pre-existing `topic-sdgs` failure remains |
| `tsc --noEmit` | clean (exit 0) |
| eslint touched files | 0 errors (2 pre-existing `syllabi.standardsRevision` warnings in `use-draft-syllabus-ai.ts`; 1 pre-existing cross-module boundary error at `syllabus.controller.js:584` in `listPendingAiUpdates`) |

### 49.6 Choices taken

- Override annotation lives in group metadata + events, **not** in the row mapping (shared schema is strict and apply validates mappings) — no evidence fabrication.
- Zero-match refusals become a structured card so the option is reachable (§49.3); the verbatim refusal text is preserved.
- The follow-up reuses the original instruction verbatim rather than a new "add to references" template, so the classifier re-derives the same weekly citation edit.
- Confirm dialog omitted (the card copy is explicit; proposals are never auto-applied).

## 50. INTERACTIVE PROMPT-ONLY CLARIFICATIONS (code commit `54f0a515`, 2026-11-19)

### 50.1 What exists (two clarification classes, one new UX)

Two distinct classes remain deliberately separate:

| Class | When | Surface | Persistence |
|---|---|---|---|
| STRUCTURED (`unsupported_selection`) | AFTER a proposal exists | `ClarificationCard`, 3 options (`exclude`/`move_to_additional`/`include_anyway`), shared Zod enum | C2 PATCH answer + reset-on-rerun (§39/§49) |
| PROMPT-ONLY (this section) | BEFORE any proposal — the request itself conflicts with mode/selection | two choice buttons under the terminal alert | no proposal, no PATCH; rerun resets both clarification states |

The fuzz round found 14/19 clarifications are PROMPT-ONLY: the §43 full-mode guard and the scope-conflict guard both answered "what to decide" with a `422 + requiresClarification:true + clarificationPrompt` STRING only. The instructor had to edit the request by hand. They now get two fix-it buttons, each firing a correctly adjusted NEW authorized generation.

### 50.2 Backend descriptor (terminal-error-level contract, not a card schema change)

- `backend/src/modules/ai/ai.service.js:954-955` — classifier-scope-conflict throw copies `requestStrategy.clarificationKind/clarificationAction` onto the AppError.
- `ai.service.js:970-975` — `strategyOutsideSelection` scope guard attaches `clarificationKind:"scope_conflict"`, `clarificationAction:{type:"scope_conflict", requestedKeys:[outside], currentSelection:[requestedScope]}`.
- `ai.service.js:1007-1012` — §43 full-mode guard attaches `clarificationKind:"full_mode_conflict"`, `clarificationAction:{type:"full_mode_conflict", routedKeys:[...routed], instruction:<original>}`.
- `backend/src/modules/ai/generation/request-strategy.js:311-317` — `clarification(message, descriptor = null)` helper; the scope-conflict site at `:508-518` opts in with the descriptor. Other clarifications pass only a message (backward compatible).
- Plumbing: `ai.controller.js:98-99` copies the two fields onto the failed job; `jobStore.js:184-185` `publicView` emits them on the terminal failure payload as extra optional fields (`null` when absent = today's behavior).
- **Shared-type decision (documented choice):** the descriptor types live in `frontend/src/modules/syllabus/types/ai.ts:67-97` with an explanatory comment, NOT in `shared/schemas`. The backend is plain CommonJS JavaScript with no type consumer; a shared type would only be read by the frontend and would require a shared `dist` rebuild for zero backend gain. The Clarification card schema (`ClarificationOptionSchema`) is deliberately UNTOUCHED and asserted at 3 options. Rerun construction is a pure helper in `frontend/src/modules/syllabus/utils/terminal-clarification.ts` so the payload shape is testable without the poll loop.

### 50.3 Frontend buttons + rerun semantics

- `generation-status.tsx:68-120` `TerminalClarificationChoices` renders two `Button`s in a `role="group"` under the SAME alert (`role="alert"` contract unchanged). Rendered in both the `clarificationPrompt` branch (`:229`) and the failed-event branch (`:289`); unknown/absent kind returns `null` → plain text exactly as before. Buttons are `disabled={isBusy}` and wrap long labels inside the narrow panel (`whitespace-normal`, no spacing-class restyling).
- `use-draft-syllabus-ai.ts:120` terminal-descriptor state; reset at the top of `runGenerate` alongside `setClarificationPrompt(null)`; captured from the failed poll only when `isKnownTerminalClarification` passes (`:637`). `runOptions.includeKeys` (`:238`) forces an explicit segment scope verbatim (these keys came from the backend classifier); `ignoreSelection` still forces `scoped=[] → mode "full"`. `resolveTerminalClarification` (`:640-643`) dispatches the pure helper. Books are preserved by `runGenerate`'s existing `targetBooks` default. No PATCH: the resolved-clarification reset on rerun (`:258`) is the complete state cleanup for this class.

| Choice | Rerun payload |
|---|---|
| full_mode_conflict / "Continue as \<routedKeys\> change" | `mode:"segment"`, `includeKeys:routedKeys`, original instruction, same books |
| full_mode_conflict / "Continue as full regeneration" | `ignoreSelection:true` → `mode:"full"`, `includeKeys` absent, instruction = `wholeDocumentInstruction(original)`; the whole-document commitment LEADS and the original intent follows as "Within that whole-document regeneration, apply this intent (not as a section-only change): …" so the §43 classifier does not re-narrow into a loop |
| scope_conflict / "Change selection to \<keys\>" | `mode:"segment"`, `includeKeys:requestedKeys`, unchanged instruction |
| scope_conflict / "Add \<keys\> to my selection" | `mode:"segment"`, `includeKeys:[...currentSelection, ...requestedKeys]`, unchanged instruction |

### 50.4 Live API replay (clone DB `syllabus_catalog_prod_clone_20261103`, verified)

Backend restarted with `PORT=5000` to load the new code. Replay driver: `test-records/prompt-clarity/` (artifacts copied from `/tmp/opencode/breadth/prompt-clarity/`).

- `08-F2-RESEARCH.json` spec (ITA 315 `cmwh9364l0000emsevbuas6vs`, full mode, "Use the selected research methods books as core readings."): terminal `status:"failed"`, `requiresClarification:true`, `clarificationKind:"full_mode_conflict"`, `clarificationAction:{"type":"full_mode_conflict","routedKeys":["suggested_additional_references"],"instruction":"Use the selected research methods books as core readings."}`.
- Segment scope-conflict case (`includeKeys:["learning_plan"]`, "Revise the course outcomes."): terminal `status:"failed"`, `clarificationKind:"scope_conflict"`, `clarificationAction:{"type":"scope_conflict","requestedKeys":["course_outcomes"],"currentSelection":["learning_plan"]}`.
- Both submits HTTP 202 first try; `transport` arrays empty — **transport retries 0**.

### 50.5 Playwright end-to-end (the real proof)

Full-mode conflict triggered in the UI on ITA 315 (`cmwh9364l0000emsevbuas6vs`): open editor → SAM → Books (add 2 sources) → Assist (Scope "Auto" = full) → instruction "Use the selected research methods books as core readings." → Generate.

Verbatim alert + buttons:
"Clarification needed: The instruction reads as a suggested_additional_references-only change, but you chose a full-syllabus regeneration. Choose either the suggested_additional_references-only change or a full regeneration." · buttons `["Continue as suggested_additional_references change","Continue as full regeneration"]`.

Outgoing POST payloads (captured verbatim from the browser's server-action requests):

| # | mode | includeKeys | instruction | selectedBookIds |
|---|---|---|---|---|
| 1 (initial) | `full` | absent | "Use the selected research methods books as core readings." | 2 ids |
| 2 (after narrow choice) | `segment` | `["suggested_additional_references"]` | same | same 2 ids |

Follow-up reached terminal: "1 section generated. Review the suggestions below before you apply them." / "1 section suggestion ready". `console errors=[]`. Screenshots: `test-records/prompt-clarity/ui-01-editor.png` … `ui-07-followup-terminal.png`; a second pass (`css-recheck/`, IT 4113) confirms the long label wraps fully inside the panel after the `whitespace-normal` tweak. Both runs after cookie refresh; the only interruptions were short-lived session expiry mid-session (dashboard redirect) and the expected "SAM" → "Review N" header switch once a pending proposal exists — harness timing, not product behavior.

NO applies. PROPOSED count **114** (APPLIED 9, REJECTED 25, SUPERSEDED 1); no new proposal from either conflict replay (latest proposal created 2026-11-18T17:08:46.924Z, before the replays).

### 50.6 Gates

| Gate | Result |
|---|---|
| Backend focused `ai-prompt-clarification-descriptor` | 4/4 |
| Backend `ai-update-generation-pipeline` | 34/36 — 2 known baseline (`final2-failures.txt`); new PIPE-CLARIFY scope+full descriptor assertions pass |
| Full backend suite | 1675 tests / 1630 pass / **38 fail, byte-identical to `test-records/retest-r12/final2-failures.txt` via `diff` (zero new)** / 7 skip |
| Frontend vitest (targeted) | 28/28 |
| Frontend vitest (full) | 2 fail / 238 pass — both pre-existing SDG failures (`topic-sdgs`, `create-syllabus-sdgs`); baseline had 7 |
| `tsc --noEmit` | clean (exit 0) |
| eslint touched files | 0 errors (2 pre-existing `syllabi.standardsRevision` warnings in `use-draft-syllabus-ai.ts`) |

### 50.7 Commits

- `54f0a515` — `feat(ui): choice buttons for terminal-level clarifications` (code + tests).
- docs commit — `docs: record interactive prompt-only clarifications (§50)`.

---

## 51. Deterministic output formatting — references shape + rubric alignment (2026-11-19, HEAD `44b7f810`)

User's two reports: (1) "Add this book…" additions to **Suggested Additional References** should land in the canonical **Books** list without touching existing entries/category groups; (2) generated **Course Assessment Measures** rubric tables have LEFT-aligned headings/scores while the imported samples center them. Both fixes shipped in ONE gate cycle and ONE deploy.

### 51.1 Ground truth (SELECT-only, DB verified first)

DB: `syllabus_catalog_prod_clone_20261103` (backend `.env`). ITA 315 `cmwh9364l0000emsevbuas6vs`, `suggested_additional_references` = 4316 bytes: `<p style="text-align:justify;margin-top:0pt;margin-bottom:0pt;line-height:1.15"><span><strong>Books</strong></span></p>` + `<ul data-list-style="disc" data-list-indent="36" data-list-hanging="18" style="--list-indent:36pt;--list-hanging:18pt">` + `<li><p style="text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1"><span>citation</span></p></li>`… ; **FOUR** `<ul>`s (Books, Professional Organizations and Standards, Scholarly Databases and Digital Libraries, Research and Academic Writing Tools), separated by empty `<p>`, 17 `<li>`s. Books list `</ul>` starts at byte **1504** — the *first* list after the heading, NOT the last. BSCS `cmwkp160n0008qwse55hqkmna` is the messy-HTML twin: multi-span `<li>`s and `margin-bottom:0.25pt;line-height:1.0375`; category groups still follow the Books list.

Rubric baseline: ITA 315 `course_assessment_measures` = 4 tables, **33** `text-align:center` (header row + numeric score bands; prose cells left/justify). IT 4113 = 4 tables, **101** center. Template binding `cmw3bfkv70003d7seat5iemp1`: `course_assessment_measures` has `semantic.role:"rubric"`, `confirmed:true`, pipe-delimited `exampleContent` (4012 chars); `suggested_additional_references` has `resourceContent:"references"`, `exampleContent` **1627 chars** starting `Books\n\t…`. Generated artifact `test-records/retest-r12/baseline.json`: 4 tables, **0** center (bare `<th>/<td>`).

### 51.2 Root causes and fixes (files / lines)

| ID | Root cause | Fix (file, line) |
|---|---|---|
| F0 | No single canonical renderer | NEW `backend/src/modules/ai/references/reference-html.js` — pure module: byte-exact `BOOKS_HEADING`/`LIST_OPEN`/`LIST_CLOSE`, `bookItem`, `escapeHtml`, `isFormattedReferencesCell`, parse5 `booksListEndOffset`, `appendBooksToReferences`, `canonicalizeBooksList`, `normalizeRubricTableAlignment` |
| F2 / RC1 | `hasTemplateExample` only accepted `resourceContent === "mixed"`, so `resourceContent:"references"` took the "ONE PER LINE, never HTML" prompt branch | `llm/prompts.js:203-219` (predicate calibrated to the verified 1627-char Books example so short prose fixtures keep their pinned contract) + appended byte-contract sentence to the HTML branch; mirror `generation/reference-postprocess.js:63-79` (`hasTemplateExampleContent`) |
| F3 / RC2 | `insert_text` of a plain citation into a formatted cell went through the generic `<p>`/bare-`<li>` path | `generation/operation-text.js:73-93` — checks **`target.owner.root`** (live replay proved the target can be a block *inside* the cell) and server-renders through F0 |
| F3 / RC3 | `appendReferences` threw "Ambiguous references target" / targeted the wrong `<ul>` | `generation/html-adapters.js:327-350` — empty cell → F0 canonical wrapper; formatted cell → F0 instead of multi-list guessing; non-canonical/legacy cells keep the pinned bare-`<li>` contract |
| F3 / RC4 | `updateBibliographyText` used last-`<ul>`-wins while `inReferences` | `references/citation-matching.js:57-99` — formatted cells: offset-splice removals (no re-serialize, no nested double-removal) + F0 add into the Books list; legacy path untouched otherwise |
| F4 | Hash/mapping must follow the final cell | All `citationCellHash` recomputes (`:569`, `:1259`, `:1560` etc.) already derive from the final cell; F0 changes no hash logic. Read path `citationLinesFromReferenceText` untouched |
| FIX B (a) | prompt never required centered headers/scores | `llm/prompts.js:697` — rubric branch now states headers (first row) and purely numeric/percentage cells MUST carry `style="text-align:center"`; prose descriptors stay left |
| FIX B (b) | model emits bare `<th>/<td>` | `reference-html.js` `normalizeRubricTableAlignment` (parse5, offset-spliced per table) + `reference-postprocess.js` `normalizeDeterministicOutputFormatting` on `clearUnverifiableReferencesOnOutage` — the shared post-generation choke point in BOTH paths |

**Writer-site audit (nine `\n`-join sites, documented verbatim at `reference-postprocess.js:21-35`):** CHANGED — `html-adapters.js:327` (empty → F0 wrapper), `html-adapters.js:364-382` (formatted → F0 Books target). ROUTED ELSEWHERE — `reference-postprocess.js:280` (operation payload stays plain; `operation-text.js` renders it server-side), `reference-repair.js:867` (outside allowed file set; its single-list HTML output canonicalized in `humanizeReferenceKeys` via `canonicalizeBooksList`). DELIBERATELY SKIPPED — `:322` (human review prose), `:562` (mapping record, hash derived downstream), `:890`/`:1196`/`:1255` (weekly plain-text cells; no formatted baseline; RF05 pins separator style), `html-adapters.js:362` (no Books heading, no baseline shape). FIX B deliberately skips `grading_system`/`grading_computation` (no table example) and every other prose field.

### 51.3 The invariants

1. `<strong>Books</strong>` occurs exactly once; heading byte-equals the canonical constant.
2. Exactly one Books `<ul>` follows the heading; added entries are `<li><p style="…0pt…line-height:1"><span>citation</span></p></li>` (legacy messy entries keep their own styling).
3. Every pre-existing canonical citation occurs exactly once, inside `<li>`.
4. **`after.replace(addedItems, "") === before`** — byte-zero side effects on every untouched byte (category groups included).
5. `citationLinesFromReferenceText` still yields the lines (20 → 21 on one add); `citationCellHash(after) !== citationCellHash(before)` and removing the added item restores the original hash.

### 51.4 Live evidence (all proposals, NO applies)

Backend restarted on `44b7f810`-tree, cookies refreshed, DB as above. Full artifacts `test-records/fmt-fix/` (+ `/tmp/opencode/breadth/fmt-fix/`).

| Run | Book / syllabus | Terminal | Verbatim invariant results |
|---|---|---|---|
| `A-ITA315-v2` | Waring 2021 · ITA 315 · `prop_a056d3b10e98550d4d05a1b3` | `done`, 12.4s | 1 PASS (count=1 heading=true) · 2 PASS (4 lists, 7 items, addedItemCanonical=true) · 3 PASS (6 books, once each) · 4 PASS (`addedLen=306`, equal=true) · 5 PASS (`20→21`, hash restored) · 3/3 category lists byte-identical · D2/D3 clean |
| `A-BSCS` | Verma 2023 · BSCS · `prop_72e7e6bba22a45f4c86d0494` | `done`, 10.6s | 1 PASS · 2 PASS (2 lists, messy baseline retained, added item canonical) · 3 PASS · 4 PASS (`addedLen=256`, equal=true) · 5 PASS (`5→6`) · 1/1 category byte-identical · D2/D3 clean |
| `C-BLIS-control` | 24-style spec · BLIS | `failed`, `CONSTRAINT_VIOLATION`, no proposal | Cell SELECTed after run **byte-identical** (4810 chars); verbatim "…already contains seven populated book entries; no empty reference cells exist in the selected scope…" — plain text |
| `B-RUBRIC-FULL-ITA315` | ITA 315 · `prop_ac9e2bfdc2e8a5bef3879a4f` | `done`, `section_text`, 33.1s | 24 `text-align:center`; first-row cells **2/2**, numeric/score cells **16/16** centered; prose descriptors unchanged |
| Deterministic normalizer on committed generated artifact | `baseline.json` cam cell | offline | **0 → 24** center, `changed:true` |
| `B-RUBRIC-ITA315` | explicit "center …" instruction | `failed`, `UNSUPPORTED_OPERATION` | CORRECT GUARD: "…requires paragraph alignment, which is not a supported AI operation… alignment must be applied in the document editor." |

An early replay (`prop_5898608ef8a0d548fa1dda26`) exposed RC2 live: a bare `<li>` was inserted because the target was a block *inside* the cell; fixed by checking `owner.root` (v2 is the post-fix replay). One transport failure ("LLM tool stream did not complete") → one retry; a following content-only instruction succeeded.

### 51.5 What the output now guarantees

A formatted reference cell is changed **only** by splicing canonical `<li>` bytes into the Books list; every other byte — category headings, grouping `<ul>`s, empty `<p>` separators, author `<span>`/`<em>` styling — is preserved. A newly created reference section gets the exact baseline wrapper. Rubric header and numeric/score cells are centered deterministically (prompt + server normalizer); prose descriptors and unformatted fields are left alone. Alignment never becomes a model formatting operation (guard preserved).

### 51.6 Gates

New `backend/tests/ai-reference-html-shape.test.js` = 13/13 (exact ITA 315 fixture, 5 invariants, empty/plain/writer paths, FIX B cases). Focused suites (`ai-citation-selection-refusals`, `ai-topic-citation-contract`, `ai-reference-count`, `ai-operation-references`, new file) **165/165**. Full backend **1688 tests / 1643 pass / 38 known failures (byte-identical to `test-records/retest-r12/final2-failures.txt`, ZERO new) / 7 skip**. eslint touched files: 0 new errors (1 pre-existing `no-useless-assignment` at `reference-postprocess.js:1586`, confirmed present at HEAD as `:1526`). No applies. PROPOSED 117 → 122 (+5); APPLIED 9 / REJECTED 25 / SUPERSEDED 1 unchanged. Transport retries: 1.

Commits: `44b7f810` — `fix(ai): deterministic reference-list rendering and rubric table alignment`; docs — `docs: record deterministic output formatting (§51)`.

## 52. Housekeeping — stale PROPOSED cleanup protocol (2026-11-19, LOCAL clone only)

User-approved housekeeping on the LOCAL clone DB only (`syllabus_catalog_prod_clone_20261103`, verified first via `SELECT current_database()`); prod stays out of reach and untouched. No DELETE, no content/schema/config changes — status flip only.

- **TTL source (verbatim):** `backend/src/modules/ai/generation/proposal-service.js:28` — `const PROPOSAL_TTL_MS = 30 * 60 * 1000; // unapplied proposals expire after 30 min`. `expiresAt = createdAt + PROPOSAL_TTL_MS` (`:432`/`:484`); the apply-path 410 keys on `proposalService.isProposalExpired` (`:516-525`) → `new Date(proposal.expiresAt).getTime() < Date.now()`, with carve-outs for `APPLIED` and non-empty `appliedGroupIds`. Effective expired predicate: `status='PROPOSED' AND expiresAt < now AND appliedGroupIds empty`.
- **Schema fact:** model `SyllabusAiUpdate` → table `syllabus_ai_update`; `status String`, `expiresAt DateTime`, `groups Json`; **no `rejectedAt` column** (confirmed via `information_schema.columns`) — the flip sets `status='REJECTED'` only; `groups`/`createdAt`/`expiresAt`/ids untouched.
- **Clean cutoff:** newest expired row 31 min old, oldest retained "fresh" row 28 min old — no boundary ambiguity; `expiresAt − createdAt = 30min` on every row, zero disagreement between the expiresAt and createdAt threshold methods.
- **Before:** PROPOSED 122 / REJECTED 25 / APPLIED 9 / SUPERSEDED 1. Expired candidates 118; fresh retained 4 (ITA 315 `cmwh9364l…` ×3, BSCS `cmwkp160n…` ×1).
- **After:** PROPOSED 4 / REJECTED 143 / APPLIED 9 / SUPERSEDED 1. **118 flipped**, 0 deletes; the same 4 fresh PROPOSED rows remain (set-compared, unchanged).
- **Per syllabus (PROPOSED before → flipped → after):** `cmweqs6rl…` 62→62→0; `cmweqphg3…` 37→37→0; `cmwh9364l…` 9→6→3; `cmwh96yj6…` 5→5→0; `cmwjqxjlz…` 3→3→0; `cmwkp160n…` 3→2→1; `cmwkp1n7r…` 2→2→0; `cmwhd5bsz…` 1→1→0.
- **Verification:** all 118 ids re-read as REJECTED with `createdAt`/`expiresAt` equal to before; 3 full-row spot-checks (2 flipped, 1 fresh) compare `groups`/`appliedGroupIds`/`receipt`/hashes/etc. equal — the two flipped rows carry 9 groups each, so content preservation is meaningful.
- **Redo in future cycles:** from `backend/`, run a one-off CJS requiring `src/shared/lib/db` (Prisma + adapter-pg; `.env` supplies `DATABASE_URL`): (1) assert `current_database()` is the clone; (2) SELECT-only inventory all `status='PROPOSED'` rows incl. `expiresAt`/`appliedGroupIds`, snapshot to JSON; (3) recompute candidates with client `Date.now()` exactly as `isProposalExpired` does and assert the set matches the snapshot; (4) `updateMany({ where:{ id:{ in:ids }, status:'PROPOSED' }, data:{ status:'REJECTED' } })`; (5) re-run the inventory and diff against the snapshot. Scripts + `before.json`/`after.json` live in `/tmp/opencode/cleanup/`.

## 53. Sequential paisa-isa build — multiple orderings, applied between steps (2026-11-19, worktree HEAD `c6483381`)

The user's real workflow question: build ONE section at a time in DIFFERENT orders, accepting between steps. Test-only round: 4 orderings × 3-4 steps + labeled rephrased retries, all on the four authorized test drafts. NO production DB, NO code/config writes, NO other drafts.

**Ground truth verified first.** DB `syllabus_catalog_prod_clone_20261103` (30 public tables, `SELECT current_database()`); backend :5000 = 401 unauthenticated, frontend :3000 = 200. Environment correction: brief said worktree HEAD `0a11be42` = main; the actual `syllabus-system-book-selection` worktree sits at `c6483381` (§52, one commit ahead of main's `0a11be42`). Worked in the real worktree; no branch/HEAD changes.

**Flow used (mirrors the UI's Accept, `frontend/.../apply-ai-update.action.ts:44-85`):** sign-in `POST /api/auth/sign-in/email` → cookie per step; `POST /api/v1/ai/generate-syllabus` (202, `{mode:"segment", includeKeys:[key], contextSections: all OTHER sections, currentContents, instruction, withBookLookup:true, baseUpdatedAt: fresh draft updatedAt, requestId}`) → poll `GET /api/v1/ai/generate-syllabus/:jobId` to terminal → `GET /api/v1/syllabus/:id/ai-updates/pending` → `POST /api/v1/syllabus/:id/ai-updates/:proposalId/apply` body `{groupIds:[target-section groups]}` → reload draft. Apply = 200 + `message:"AI update applied successfully"` + receipt present + `updatedAt` bump every time; next run re-sends that fresh `updatedAt`, **no false 409**. M2 `model` event present on every one of 14 canonical jobs.

### 53.1 The section-hash matrix (headline artifact)

Every cell = SHA-256 of the canonical section value from the reloaded draft AFTER the step's apply. **CHG** = hash changed on that step; `·` = unchanged. A section may change only on its own step. Full per-step request/job/apply/pending/hash/diff files in `test-records/seqbuild/track-{A,B,C,D}/`.

| Track / ordering | Step (target) | LP | CO | CAM | SAR | Outline | Terminal | Apply |
|---|---|---|---|---|---|---|---|---|
| **A** IT101, LP first | 1 `learning_plan` | **CHG** | · | · | · | · | proposal | 200 |
| (near-empty fresh proxy) | 2 `course_outcomes` | · | **CHG** | · | · | · | proposal | 200 |
| | 3 `course_assessment_measures` | · | · | **CHG** | · | · | proposal | 200 |
| | 4 `suggested_additional_references` | · | · | · | **CHG** | · | proposal | 200 |
| **B** BSCS, CO first | 1 `course_outcomes` | · | **CHG** | · | · | · | proposal | 200 |
| | 2 `learning_plan` | · | · | · | · | · | clarification | none |
| | 3 `suggested_additional_references` | · | · | · | **CHG** | · | proposal | 200 |
| | 4 `course_assessment_measures` | · | · | · | · | · | refusal | none |
| **C** BLIS, refs first | 1 `suggested_additional_references` | · | · | · | **CHG** | · | proposal | 200 |
| | 2 `learning_plan` | · | · | · | · | · | clarification | none |
| | 3 `course_assessment_measures` | · | · | **CHG** | · | · | proposal | 200 |
| **D** ITA315, regenerate-back | 1 `learning_plan` | **CHG** | · | · | · | · | proposal | 200 |
| | 2 `course_outcomes` | · | **CHG** | · | · | · | proposal | 200 |
| | 3 `learning_plan` (re-polish) | · | · | · | · | · | clarification | none |

**ZERO cross-contamination cells across all 14 canonical steps.** Whenever a step applied, ONLY its target section hash changed; `course_outline` never changed; LP↔CO↔CAM↔SAR stayed isolated. Apply-after-apply was clean (A 4/4; B CO-step-1 then SAR-step-3 left CO untouched; D LP-step-1 then CO-step-2 left LP untouched).

Verdicts: **A PASS 4/4** · **B 2/4** (2 non-proposal terminals) · **C 2/3** (1) · **D 2/3** (1). M2 14/14. No HTTP 500, no transport retries.

### 53.2 Applied drafts note — what each fixture now carries (test fixtures, not production)

- `cmweqphg30001u9seyysrzc3i` (IT 101) — built fresh in order **LP → CO → CAM → refs**; all four sections now populated (LP weekly topics, CO, a centered-scores rubric, canonical Books list). Final `updatedAt` `2026-11-18T20:31:44.550Z`. No pending proposals.
- `cmwkp160n0008qwse55hqkmna` (BSCS) — **CO** regenerated (step 1), **refs** regenerated (step 3), then the two labeled retries filled **LP** and **CAM** (list-shaped rubric, individual rows). Verbatim step 2/4 instructions still failed. One **pre-existing** stale PROPOSED (`prop_72e7e6bb…`) remains. Final `updatedAt` `2026-11-18T20:37:52.871Z`.
- `cmwkp1n7r000aqwsex95gwfzr` (BLIS) — **refs** regenerated (step 1), **CAM** regenerated (step 3), **LP** filled by labeled retry-3. Verbatim step 2 instruction ("referencing those books") failed. Final `updatedAt` `2026-11-18T20:41:12.158Z`. No pending proposals.
- `cmwh9364l0000emsevbuas6vs` (ITA 315) — **LP** rewritten (step 1), **CO** sharpened (step 2), **LP** re-polished by labeled retry (the regenerate-back case: that second LP apply changed ONLY `learning_plan`, leaving the now-applied `course_outcomes` byte-identical). Three **pre-existing** stale PROPOSED rows remain. Final `updatedAt` `2026-11-18T20:39:06.162Z`.

### 53.3 Defects, ranked (verbatim, unfixed — diagnose-only round)

1. **Scope-classifier over-broad refusals kill otherwise-valid section edits.** 3 of 4 canonical failed steps. B2 verbatim: `This request targets course_outline, course_requirements, but the current selection is learning_plan. Select the requested section or rephrase the request.` D3 verbatim: `The request targets course_outline, but the current selection is learning_plan. Select the requested section or widen the selection.` C2-attempt2 verbatim (naming another section in the prompt is itself enough): `The request targets suggested_additional_references, but the current selection is learning_plan.` Pattern: phrases like "15-week", "the Week 5 entry", or naming a referenced section widen the inferred scope beyond the explicit `includeKeys` and hard-fail (no proposal). Rephrasing to section-neutral wording (B2, D3) PASSed. Same class as §48 defect #1 / §43 scope-conflict, now hitting the paisa-isa builder rather than full mode.
2. **Rubric whole-list replacement guard fails on imported list-shaped rubrics.** B4 verbatim: `Whole-list text replacement must preserve its item count and nested structure. Edit individual list items instead.` (events: `repair` → `failed`, `INVALID_GENERATION`). Rephrase "edit individual rubric rows only, keeping the list structure intact" PASSed. The guard is correct; the model's first plan was not, and there is no in-band hint to the instructor other than the refusal text.
3. **J2 — stale PROPOSED rows survive a new generation round (server-side).** `use-draft-syllabus-ai.ts:250-266` clears the in-memory proposal on each run, but nothing demotes an already-PROPOSED DB row when a NEW run starts (demotion only happens for still-running superseded jobs, `proposal-service.js:881-898`). Pre-existing rows created 19:34-19:41 (before this round): BSCS 1 (`prop_72e7e6bb…`, baseUpdatedAt = the old draft version), ITA315 3 (`prop_a056…`, `prop_8880…`, `prop_ac9e…`). The pending endpoint returned 2 proposals after B1/B3 and 4 after D1/D2; a reload recovery (`fetchPendingProposals` → `proposals[0]`, latest-first) shows the newest, but the stale ones remain listed and would 409 if applied against the moved draft. Honest readout: "cleared between steps" is true for the in-session review surface, NOT for the durable pending list.
4. **J4 — generated rubric omitted the `<table>` wrapper.** Track A step 3 output: `<p><strong>MIDTERM PROJECT RUBRIC…</strong></p><thead><tr><th rowspan="2" style="text-align:center">Criteria</th>…<tbody>…` with **0 `<table>` elements**. Centering itself held (24/24 header cells, 16/16 numeric cells centered), and §51's normalizer correctly ignores the orphan fragment; but the canonical table shape did not fire. ITA315's imported 4-table rubric stayed intact (33 `text-align:center`, 8/8 header, 20/20 numeric centered) across all LP/CO edits.
5. **C2 retry-1 — honest no-op on ungrounded books (safety, UX friction).** Verbatim: `The request produced no reviewable changes. Nothing was saved.` Events: `Row 5: review scope is unknown`, `campus_minimum_unmet`, `citation_reuse … 0 supported`. Not a fabrication defect (fail-closed held); the builder gets no actionable next step from that message alone.

### 53.4 Invariants / wraps (honest UX readout)

- **J1 apply** — 10/10 canonical applies + 4/4 successful retry applies = 14/14, every one 200 + receipt + `updatedAt` bump; fresh `baseUpdatedAt` on the next run, no false 409. The "apply between steps" protocol works and is required by the design (a new run drops the prior pending proposal from the review surface).
- **J2 state reset** — in-session honest (one reviewable proposal, never stacked); durable pending list honest-but-noisy (defect 3).
- **J3 isolation** — perfect 14/14; segment mode + `contextSections` exclusion + group-targeted apply kept every already-applied section byte-identical. The regenerate-back case is PROVEN by the labeled D3 retry: second LP apply changed only `learning_plan`.
- **J4 formatting** — all four drafts: exactly one `<strong>Books</strong>`, canonical `data-list-style="disc"` list, zero `N/A` cells; rubric centering held where a rubric was generated/edited (defect 4 is the wrapper, not the centering).
- **J5 coherence (soft, not scored)** — A's fresh build reads end-to-end: LP topics (computing basics, productivity tools) → CO wording → a "MIDTERM PROJECT RUBRIC: Productivity Tools for Organizational Tasks" with 20/15/10/5 bands → an intro-computing Books list. B (after retries) has CO → LP → refs → list-shaped rubric; C (refs → LP → rubric) keeps the Buenrostro/Dar Juan/LCSH references in the LIS plan; D's Week-5 polish sits on top of the sharpened CO without rewriting it. Coherence is descriptive, not guaranteed by the pipeline — ordering is instructor-driven.
- **J6** — no 500s; all failures are structured `reasonCode` + plain-text, actionable messages; M2 model event on every job (`deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1`).

**What a paisa-isa builder experience is like now:** the good path is genuinely smooth — pick one section, short prompt, Accept, watch ONLY that section change, repeat in any order, and the draft version hand-off between steps just works. The friction is entirely at the prompt/classifier boundary: natural phrasings that mention a week label or another section are read as scope changes and hard-fail with a clarification prompt instead of a proposal, so "accept between steps" occasionally becomes "rephrase, regenerate, then accept." A builder with a populated imported draft also needs to know to say "edit individual rows" for a list-shaped rubric. No stacking of stale suggestions in the active review surface; a reload can still surface old ones.

### 53.5 Labeled rephrased retries (supplementary, not in the canonical matrix)

| Retry | Verbatim instruction | Terminal | Apply | Changed | Verdict |
|---|---|---|---|---|---|
| B2 | "Draft the Learning Plan with weekly topics and measurable outcomes aligned to the Course Outcomes." | proposal | 200 | `learning_plan` | PASS |
| B4 | "Revise the existing Course Assessment Measures by editing individual rubric rows only, keeping the list structure intact, so the scoring rubric is consistent with the learning plan." | proposal | 200 | `course_assessment_measures` | PASS |
| C2 a1 | catalogue-search phrasing | failed | none | none | no reviewable changes (grounding) |
| C2 a2 | named "Suggested Additional References" in the prompt | clarification | none | none | scope mismatch |
| C2 a3 | "Draft the Learning Plan for an Indexing and Abstracting course with weekly topics and outcomes." | proposal | 200 | `learning_plan` | PASS |
| D3 | "Rewrite the Week 5 row of the learning plan with clearer, measurable outcomes." | proposal | 200 | `learning_plan` | PASS (CO preserved) |

**Artifacts:** `/tmp/opencode/seqbuild/` (driver.mjs, retry.mjs, finalize.mjs, `SEQBUILD-RESULTS.md`, `consolidated.json`, `track-{A,B,C,D}/` + `retries/`) copied to `test-records/seqbuild/`. Commit `test(archive): sequential section-by-section build round (§53)` + `docs: record sequential build round (§53)`.

## 54. Rubric table wrapper + dead-end message + pending filter fixes (2026-11-19, worktree HEAD `e5d43571`)

Three low/medium defects from §53 (J4, C2 retry-1, J2) fixed in ONE gate cycle, live-verified, then deployed. All on the same clone DB `syllabus_catalog_prod_clone_20261103` (guarded with `SELECT current_database()` first). NO data migration, NO config/ai_config change, NO applies, NO frontend change.

### 54.1 Root causes

- **#3 (HIGH) J4 orphan table fragments.** Generated `course_assessment_measures` (IT 101 `cmweqphg30001u9seyysrzc3i`) stores **0 `<table>` but 4 `<thead>` + 4 `<tbody>` + 24 `<th>` + 95 `<td>`**. The browser HTML parser drops table fragments outside `<table>` → one dense run-on paragraph (§51 centering dies with the tags); the export builder (`template-export.service.js` → `templates/builder/html-parse.js` `parseHtmlToParagraphs`) pre-extracts only `<table…>…</table>` → **0 table blocks** while the imported ITA 315 baseline yields 4.
  - **§51 corrigendum (latent second cause):** `normalizeRubricTableAlignment` used `parse5.serialize(tableNode)`, which serializes a node's **children, not the node** — for a `<table>` it returned only `<thead>/<tbody>`, silently stripping the wrapper. The §51 tests asserted centered cells but never asserted `<table>` survived, so this stayed hidden. Fixed by re-attaching the original opening tag (attributes preserved) and `</table>`.
- **#5 (low-medium) no-op dead-end.** Job `256d4dec36fbf7736b49e4e0` failed with the generic `The request produced no reviewable changes. Nothing was saved.` while the real reasons (`Row 5: review scope is unknown…`, `campus_minimum_unmet_or_unresolved`, `0 … supported`) lived only in job events. The UI's failed-alert renders `job.error` only, so the instructor had no next step. Fail-closed was correct; the message was not actionable.
- **#4 (low) expired proposals offered.** `listPendingAiUpdates` (`syllabus.controller.js`) returned the latest five `PROPOSED` rows regardless of `expiresAt`; clicking one 410s (guarded, but noise). The apply path already defines expiry via `proposal-service.js:516-525` `isProposalExpired` (30-min TTL, carve-outs for `APPLIED` / non-empty `appliedGroupIds`).

### 54.2 Implementation and normalization-layer choices

- **Shared pure util, re-exported at the §51 home.** `ensureTableWrappers(html)` lives in NEW `backend/src/shared/utils/table-wrappers.js` — a byte-preserving scanner that wraps each orphan `<thead>` (with following `<tbody>`/`<tfoot>`/bare `<tr>` run) not already inside a `<table>`. It inserts only `<table>`/`</table>` (rowspan/colspan/styles untouched), handles MULTIPLE blocks per cell, and is idempotent. Placement decision (documented in the file): this repo's `eslint-plugin-boundaries` only permits cross-module imports to another module's `index.js`; the read-time consumers are in `templates` and `syllabus`, so a shared util avoids a barrel cycle / new boundary edge. `references/reference-html.js` re-exports it as the §51-facing canonical home.
  - **Write-side (§51 choke point):** `reference-postprocess.js` `normalizeDeterministicOutputFormatting` now runs `normalizeRubricTableAlignment(ensureTableWrappers(result[key]))` — wrap FIRST, then center — for rubric-bearing fields only (`isRubricBearingEntry` gate unchanged). Both generation paths already funnel through `clearUnverifiableReferencesOnOutage`.
  - **Read-time, no migration:** (a) `syllabus.service.js` `findSyllabusById` returns `normalizeContentsTableWrappers(standards.contents)` — recursive over string leaves with a cheap `/<(thead|tbody|tfoot|tr)\b/i` prefilter, non-mutating; (b) `html-parse.js` `parseHtmlToParagraphs` wraps string input before table pre-extraction, so the FINAL DOCX/PDF gets real tables. `citationLinesFromReferenceText`/hash read paths untouched.
- **#5:** NEW pure `backend/src/modules/ai/generation/failure-reasons.js` `withGroundingReasons(message, events)`; wired into the job failure construction in `ai.controller.js` `.catch()`. Only the exact generic no-op message is enriched; verbatim reason-event text (`grounding_gap`, `guard_rejected`, `citation_reuse`) is appended, capped at 3 events / 600 chars; `model`/`citation_timing`/`failed` noise excluded; no new `clarificationKind`, no frontend change. Jobs with no reason events stay byte-identical.
- **#4:** NEW pure `unexpiredProposals(records)` in `proposal-service.js` = `records.map(fromRecord).filter(p => !isProposalExpired(p))` (same predicate as apply, incl. carve-outs). Controller fetches a bounded 50, filters, then `slice(0,5)` — client shape and five-item limit unchanged.

### 54.3 Live evidence (backend restarted on the new tree; cookies refreshed; no applies)

| Probe | Verbatim result |
|---|---|
| DB guard | `[{"db":"syllabus_catalog_prod_clone_20261103"}]` |
| IT 101 stored `course_assessment_measures` | `RAW_STORED {"len":10424,"table":0,"thead":4,"tbody":4,"th":24,"td":95,"center":24}` → `AFTER_WRAP {"len":10484,"table":4,…}` · `IDEMPOTENT true` |
| Export probe (IT 101 stored cell) | `EXPORT_BLOCKS total=11 table_blocks=4` (was 0) · shapes `7r/6r/7r/7r` · `CRITERIA_TEXT_PRESENT true` |
| ITA 315 imported baseline (control) | `RAW_STORED {"table":4,"thead":0,"tbody":4,"th":0,"td":160,"center":33}` → `AFTER_WRAP` byte-identical · `table_blocks=4` · `IDEMPOTENT true` |
| Playwright editor DOM (IT 101 §51 section) | `tableCount: 4`; rows `7/6/7/7`; headers first-row `["Criteria","Rating"]` with `firstRowAlign ["center","center"]`; `centeredTh 6/6` per table; `thBorders/tdBorders ["1px solid" × 4]`; `borderCollapse: collapse`; editor HTML `…<div class="tableWrapper"><table style="min-width:125px;">…`. Screenshot `it101-rubric-editor.png` — bordered grid, centered headers/scores, visually matching ITA 315 screenshot `ita315-rubric-baseline.png` (4 tables, 33 centered cells). |
| Generation replay A — rubric (no apply) | job `cfd535f4520484a4c3598295`, `done`, proposal `prop_33de129b26dd6532325a6695`; proposal CAM `{"len":10456,"table":4,"thead":4,"tbody":4,"th":24,"td":95,"center":24}` — proper `<table>` wrappers in the PROPOSAL content; head `<p><strong>MIDTERM PROJECT RUBRIC…</strong></p><table><thead><tr><th rowspan="2" style="text-align:center">Criteria</th>…` |
| Generation replay B — ungrounded no-op (no apply) | job `4f995f8dc5c5657c848bc0e6`, `failed`, `GENERATION_FAILED`, no proposal; new terminal `error` = `The request produced no reviewable changes. Nothing was saved. Bibliography constraints need review: campus_minimum_unmet_or_unresolved, recent_minimum_unmet_or_unresolved. No unrelated sources were added to fill a quota. Tried 24 retained and 24 post-block shared candidate/component pair(s); 0 and 1 component(s) supported respectively. Shared block searches: 0. Attempts may reuse a decision or remain unassessed when the budget ends.` (grounding reasons now in the instructor-facing message; verbatim event text) |
| Pending list (HTTP `GET /v1/syllabus/:id/ai-updates/pending`) | BSCS `cmwkp160n…` (1 stale) → `returned=0`; ITA 315 `cmwh9364l…` (3 stale) → `returned=0`; IT 101 → `returned=1` (fresh replay `prop_33de…`, `expiresAt 2026-11-19T05:41:26.608Z`) — expired absent, valid included |

Artifacts: `/tmp/opencode/rubric-fix/` copied to `test-records/rubric-fix/` (probe + replay scripts/JSON/logs, screenshots, pending check, full-suite log, failure diff). PROPOSED +1 from replay A; no APPLIED/REJECTED/SUPERSEDED changes. Transport retries: 0.

### 54.4 Gates

- New `backend/tests/ai-rubric-wrapper-fixes.test.js` = **14/14** (single + 4-block orphan wrap, idempotency, already-wrapped untouched, attribute preservation, bare `<tr>`, export-parser ≥4 table blocks, choke-point wrap-then-center, non-rubric byte-identical, #5 recorded case + no-events control, #4 expired/valid/carve-out).
- §51 `ai-reference-html-shape` = **13/13** (all invariants still pass, including the corrigendum on real tables).
- Focused suites (`ai-update-generation-pipeline`, `ai-citation-selection-refusals`, `ai-topic-citation-contract`, `ai-reference-count`, `ai-reference-html-shape`, new file) = **193/195** — the only 2 failures are the documented pre-existing `Real Learning Plan fields…` and `RF01/RF02…`.
- Full backend `node --test "tests/*.test.js"` = **1702 tests / 1657 pass / 38 fail / 7 skip**; exact failure-name diff vs `test-records/retest-r12/final2-failures.txt` is **empty (ZERO new, ZERO missing)**.
- ESLint: **0 new errors**. Six errors on touched files are byte-identical at HEAD (verified by linting `git show HEAD:` via `--stdin`): 4 pre-existing `no-undef` in `reference-postprocess.js` `hasTemplateExampleContent` + 1 pre-existing `no-useless-assignment`, and 1 pre-existing `boundaries/dependencies` deep-require in `syllabus.controller.js`. Not touched (out of scope, pre-existing).
- Frontend vitest/tsc **skipped** (no frontend file changed; `frontend/next.config.ts` is pre-existing user-dirty and untouched).

Commits: `fix(ai): wrap orphan rubric tables, expose grounding reasons, filter expired proposals` (code + tests) and `docs: record rubric table wrapper fixes (§54)`.

## 55. Bibliography mode disposition — DROPPED by user decision (2026-11-19, worktree HEAD `c8083749`)

Docs-only section: no code, tests, deploy, or VPS access. The pre-existing dirty `frontend/next.config.ts` and all other untracked files are untouched.

- **User verdict (verbatim):** "if importing old syllabus template to new one i dont see that a problem at all" — bibliography-mode live testing **DROPPED**; old-style (standalone-bibliography) template support is **NOT a product concern**. The branch stays dormant, unit-covered, never live-tested; test only if a real template ever routes there.
- **Corrected framing:** the earlier TODO "bibliography test blocked on importing an old DOCX" was a mis-framing — the import flow always worked; nothing needed fixing there.
- **Key code facts documented (read-only investigation, no changes made):**
  1. `referencePurpose` is LLM-emitted from the prompt rule at `backend/src/modules/templates/analysis/prompt.js:20` (bibliography = complete course bibliography; additional = explicitly supplementary; omitted when uncertain → legacy bibliography contract).
  2. Routing flip = `allowsIndependentWeeklySources` (`backend/src/modules/templates/structure/semantic-mappings.js:188-192`): weekly only if EVERY reference-bearing entry has `semantic.confirmed === true` AND `referencePurpose === "additional"`; otherwise `sourceMembership = "bibliography"` (`reference-postprocess.js:698`). No runtime toggle exists.
  3. The old-DOCX route is dead for live testing: IT-316 and Web-System-3-old learning-plan tables have no references column → `planLoops.length === 0` (`reference-postprocess.js:694`) → citation planning no-ops even when routing flips; Web-System-3-old.docx also fails the app extractor ("Cannot set property 'id' of null").
  4. True old-style end-to-end support (standalone bibliography, no per-week column) = unimplemented product gap — confirmed NOT needed by user.
  5. If ever tested: clone the structure JSON into a NEW template row + flip one entry to "bibliography" + bind ONE new draft (never flip the shared template — all 8 clone drafts bind it); test: routing assert, exhaustiveness negative/positive (`topic-citation-state.js:74`), rebuildBibliography, apply dependency, and the C1 identity-blind section guard (`section/reference-postprocess.js:166-184`).

## 56. Suggestion-preview `text-align` preserved (2026-11-19, worktree HEAD `8f74e746`, deployed)

Frontend-only, presentation-only fix. No backend file touched; no generation replay, no apply, no DB write, no config change. DB verified from `backend/.env`: `postgresql://postgres:postgres@127.0.0.1:5432/syllabus_catalog_prod_clone_20261103`. The pre-existing dirty `frontend/next.config.ts` was left untouched.

### 56.1 Defect

The AI SUGGESTION preview of a generated rubric showed the `Criteria` / `Rating` / `20` / `15` / `10` / `5` header cells left-aligned, although the stored proposal and the accepted editor/export were centered. Severity low–medium: the preview misrepresents what will be saved and can trigger unnecessary regeneration; **no data loss**.

### 56.2 Root cause (verified, not re-diagnosed)

`frontend/src/modules/syllabus/components/editor/rich-text-structure-diff.tsx:10-21` — `richTextTableAttributes()` rebuilt a cell's React `style` from `width`/`min-width` only (`style: width || minWidth ? { width, minWidth } : undefined`). Parse5 → React re-emission therefore discarded the stored inline `style="text-align:center"`. Both preview renderers share this helper: `rich-text-ai-diff.tsx:47` (→ `:69` `createElement(node.tagName, attrs, inner)`) and `rich-text-structure-diff.tsx:51`. A second, nested override was observed during verification: `FieldText` renders plain cell text as `<p class="rich-text-content">`, and `globals.css:342-343` re-applies `text-align: var(--field-text-align, justify)` — so passing `textAlign` to the `<th>` alone left the visible text left-aligned.

**Stored data was never wrong.** Proposal `prop_bd0eec24e56ad9cb58d2c450` on draft `cmwnaaw9n0003spse1hgwyl3y` (real id; the report's `cmwnaaw9n00033spse1hgwyil3y` had transcription typos) stores 4 tables / 24 `<th>`, all with `style="text-align:center"` — the §54 normalizer result. The post-accept editor (`click-to-edit-field.tsx:61-64,149` → `cleanHtmlForDisplay`, which strips only font-size/font-family/color) and the DOCX export (`html-parse.js:516-522`) both read `text-align` correctly. This was **preview-only**.

### 56.3 Fix

In `richTextTableAttributes()`: extract `text-align` from the original inline style with the same declaration regex used for width/min-width, pass `textAlign` into the rebuilt React style object, and also set the `--field-text-align` custom property on the cell so the nested `p.rich-text-content` inherits the stored alignment instead of the field-level default. Only `text-align` is handled — no general style sanitizer. No backend files. Both consumption sites benefit because they share the helper. One regression test added to the existing colocated `frontend/test/rich-text-ai-diff.test.tsx` (repo pattern: tests live in `frontend/test/`, no new test file invented).

Before / after of the helper:

```js
// BEFORE
const width = style.match(/(?:^|;)\s*width\s*:\s*([^;]+)/i)?.[1]?.trim();
const minWidth = style.match(/(?:^|;)\s*min-width\s*:\s*([^;]+)/i)?.[1]?.trim();
return { className, colSpan, rowSpan, span,
  style: width || minWidth ? { width, minWidth } : undefined };

// AFTER
const textAlign = style.match(/(?:^|;)\s*text-align\s*:\s*([^;]+)/i)?.[1]?.trim();
return { className, colSpan, rowSpan, span,
  style: width || minWidth || textAlign
    ? { width, minWidth, textAlign, ...(textAlign ? { "--field-text-align": textAlign } : {}) }
    : undefined };
```

### 56.4 Live verification (read-only UI; no Accept/Reject/Apply/dismiss clicked)

| Check | Before | After |
|---|---|---|
| Criteria / Rating / 20 / 15 / 10 / 5 cells (24 instances across 4 tables): inline style | none | `text-align: center; --field-text-align: center;` |
| Same cells: computed `text-align` | `justify` | `center` (24/24) |
| Nested `p.rich-text-content` suggestion text: computed `text-align` | `justify` | `center` (24/24) |
| Review chrome | `Review 9` | `Review 9` unchanged |
| DB `syllabus_ai_update` counts | PROPOSED 1 / REJECTED 3 | PROPOSED 1 / REJECTED 3 (unchanged) |

Screenshot after: `test-records/align-fix/preview-centered-final.png`; DOM evidence: `test-records/align-fix/preview-dom-after.json`; before evidence: `test-records/center-check/center-check-preview-dom.json` + `center-check-preview-rubric.png`.

§54 regression: exact id `cmweqphg30001u9seyysrzc3i` is **absent** from this clone (`SELECT ... WHERE id LIKE 'cmweqphg3%'` → 0 rows; only 2 syllabi remain), so a live editor re-check on that id is not possible here. Archived screenshot `test-records/align-fix/it101-rubric-editor-regression.png` shows the accepted editor with centered headers; the accepted-editor code path does not consume `richTextTableAttributes`, so it is unaffected by this change.

### 56.5 Gates

- `pnpm exec tsc --noEmit` → exit 0, 0 output lines.
- `pnpm exec vitest run test/rich-text-ai-diff.test.tsx test/rich-text-structure-review-regressions.test.tsx test/ai-field-diff.test.tsx` → exit 0; 3 files, 13 tests passed.
- `pnpm exec eslint` on both touched source files + the test file → exit 0, 0 output lines (zero new errors/warnings).
- Backend suites N/A (no backend file changed).

Commits: `fix(ui): preserve text-align in rich-text suggestion preview` (8f74e746) + `docs: record suggestion-preview text-align fix (§56)`. Artifacts: `/tmp/opencode/align-fix/` copied to `test-records/align-fix/`.

---

## 57. Rubric title paragraphs centered above generated rubric tables (2026-11-19)

**User request (verbatim):** "we should cetered title of per rubrics too e.g this text COMPUTING WORKSTATION AND REQUIREMENTS PORTFOLIO RUBRIC"

### 57.1 Detection rule and scope decisions

- **Write-side is the source of truth.** `backend/src/modules/ai/references/reference-html.js` gained `isEntirelyBoldParagraph`, `centerOpeningTag`, and `centerRubricTitleParagraphs`, called at the end of `normalizeRubricTableAlignment` so the §51 rubric-bearing-field gate is reused unchanged. The choke point (`generation/reference-postprocess.js:57`) still runs `normalizeRubricTableAlignment(ensureTableWrappers(result[key]))` for `/rubric|assessment_measures/i` fields only; non-rubric fields remain byte-zero.
- **Rule (deliberately conservative):** for each `<table>` in a rubric-bearing field, the IMMEDIATELY-PRECEDING sibling paragraph (skipping whitespace text nodes and comments only) is a title ONLY if every non-whitespace text node is wrapped in `<strong>`/`<b>` — the model's observed convention `<p><strong>MIDTERM PROJECT RUBRIC: …</strong></p><table>`. Heading-caps-only prose does NOT qualify; arbitrary prose is never centered. Multiple tables per field are handled (4 rubrics → 4 titles).
- **Idempotent merge:** only the `<p>` opening tag's `text-align` is touched; other declarations, class attributes and all inner bytes survive. A second pass is a zero-byte no-op; an already-centered title stays byte-identical.
- **No read-time layer / no export parser change.** `templates/builder/html-parse.js` (retain-verbatim for imported/convention content) and all import paths are untouched. Export/editor of newly generated fields shows centered titles because the STORED HTML now carries them. **Old drafts already stored before this change keep left-aligned titles until that field is regenerated** — this is the documented behavior; no retroactive rewrite of stored content was performed.
- **Preview passthrough (frontend touched):** live verification showed the suggestion preview rendering the title as a bare `<strong>` with computed `justify`. Root cause: `shared/rich-text-review.ts` `richTextReviewUnits()` used parse5 `serialize(node)`, which emits only a node's children, dropping the `<p style="text-align:center">` wrapper (same bug class as §56's cell re-emission). Minimal one-file fix: for centered bold `<p>` review units only, use `serializeOuter(node)`; all other units stay byte-identical. `comparableAiFieldContent` ignores style attrs and apply is offset-based, so review keys/change detection/persistence are unaffected. `rich-text-structure-diff.tsx` needed no change: paragraphs are not rebuilt by `richTextTableAttributes` (only table container tags are) and `serializeOuter` already preserves their style there.

### 57.2 Live verification (read-only UI; no Accept/Reject/Apply/dismiss clicked)

| Snapshot | len | table | thead | th | total center | title-center |
|---|---|---|---|---|---|---|
| User's stored proposal HTML (`prop_bd0eec24e56ad9cb58d2c450`, SELECT-only, in-memory run) | 9417 | 4 | 4 | 24 | 24 | 0 |
| After `normalizeRubricTableAlignment` in memory | 9521 | 4 | 4 | 24 | 28 | 4 |
| One fresh segment replay (`prop_fe672ef94c6e0256a0255a1f`, proposal-only) | 8424 | 4 | 4 | 24 | 28 | 4 |

- Table substrings on the in-memory sample: byte-identical before/after. Cell centers remain 24 (28 total − 4 titles). Idempotent.
- Replay job `e2c23e6ab7d1c3c726e2f5de` → `done`; table signature `{table:4,thead:4,tbody:4,th:24,td:90}`, title-center count 4 (≥4). PROPOSED count 1 → 2 (the only DB change). Draft `updatedAt` unchanged: `2026-11-19T09:11:32.747`. Replays used: **1**.
- All 4 titles centered, including the verbatim example `COMPUTING WORKSTATION AND REQUIREMENTS PORTFOLIO RUBRIC`.

Preview computed styles after the frontend passthrough: title `<p>` inline `text-align:center` 4/4, title `<p>` computed `center` 4/4, nested `<strong>` computed `center` 4/4; §56 regression: `<th>` computed `center` 24/24 and nested `p.rich-text-content` computed `center` 24/24. Review chrome still `Review 1` with no apply. Screenshot: `test-records/title-center/preview-centered.png`.

### 57.3 Gates

- Backend: focused shape/wrapper `36/36` pass; pipeline/refusals `75/77` (the 2 failures are in `final2-failures.txt`); full suite `1711` tests, `38` failures, failure-name diff vs `test-records/retest-r12/final2-failures.txt` = ZERO NEW / ZERO MISSING; eslint on changed files exit 0 (full backend lint has 67 pre-existing errors, neither changed file appears).
- Frontend: `pnpm exec tsc --noEmit` exit 0; focused vitest 3 files / 14 tests passed; eslint on touched files exit 0 with 0 output.

Commits: `fix(ai): center rubric title paragraphs above generated rubric tables`, `fix(ui): preserve paragraph text-align in rich-text suggestion preview`, `docs: record rubric title centering (§57)`. Artifacts: `/tmp/opencode/title-center/` copied to `test-records/title-center/`.

---

## 58. Full-mode books canonicalization — one shared choke point (2026-11-19, worktree HEAD `8548ea7b`)

**User report:** "books have no format again" on fresh generation. Scope = Auto, blank instruction, fresh draft IT 101 (`cmwndkqd80001x5sed52z5jsp`, 2027-2028 / 1st Semester). Pending proposal `prop_73dc1cc52141f727f8672b21` stored 3 real CSPC catalog books as PLAIN newline-joined text (0 `<ul>`, 0 `<li>`, 0 `data-list-style`, 0 `Books` heading). Full trace: `test-records/books-fmt/FINDINGS.md`.

### 58.1 Root cause (verified, not re-diagnosed)

Blank instruction + `Scope=Auto` → `mode="full"` (`use-draft-syllabus-ai.ts:263,312,335`) → `generateFullChunked` (`ai.service.js:1419-1426,1446`). Coordinated full seeds each references key with `""` and SKIPS `rebuildCategorizedReferenceGroups` / `humanizeReferenceKeys` (`generate-chunked.js:842-846,940-951`), so the chunked path never calls `canonicalizeBooksList`. `renderAdditionalReferenceViews` then uses `updateBibliographyText` (`additional-reference-view.js:59-60`), whose no-HTML branch newline-joins `canonicalCitation` strings (`citation-matching.js:50-55`). The segment path DOES canonicalize (`section-reference-postprocess.js:221` → `reference-postprocess.js:182`), but its guard `/<ul\b/i` cannot fire on plain text. The §54/§57 choke point `normalizeDeterministicOutputFormatting` only touched rubric fields, so nothing normalized Books on the full path. Latent frontend risk: `shared/rich-text-review.ts` `serialize(node)` (children-only) dropped a canonical `<ul data-list-style>` envelope in the suggestion preview once the backend fix shipped.

### 58.2 Design — extend the shared choke point, not a second path-local patch

The user's consistency requirement: **one shared choke point; no per-path special-casing.** Chosen design:

- `backend/src/modules/ai/references/reference-html.js` gained `canonicalizePlainTextReferences(text)`: plain-text-only (no `<ul>/<ol>/<p>/…`), splits newline-joined citations, and wraps them through the §51 F0 writer `appendBooksToReferences("", lines)` → byte-exact `<strong>Books</strong>` heading + `<ul data-list-style="disc" data-list-indent="36" data-list-hanging="18">` + `<li><p><span>` items. Any cell already carrying a list or block markup is returned **byte-identical** (idempotent), so segment-path output is a zero-diff no-op.
- `backend/src/modules/ai/generation/reference-postprocess.js` extended `normalizeDeterministicOutputFormatting` (the same §54/§57 gate) with a reference-bearing detector (`/reference|bibliograph/i` on the field name **and** a Books-shaped template example ≥200 chars beginning `Books\n`/`References\n`). Rubric and reference detectors are mutually exclusive, so cross-field isolation holds. Weekly plain-text cells (no Books example) are deliberately untouched.
- `generate-chunked.js` now calls that same shared normalizer once at finalization over **all** structure entries, mirroring the segment path's `clearUnverifiableReferencesOnOutage` call. The coordinated full path authors its reference views outside `runChunk`, so those cells never passed the per-chunk gate; normalizing every field at the end makes rubric and Books formatting structurally symmetric. The call is tolerant (`?.`) of the partial `./reference-postprocess` stubs used by the orchestration tests.

Frontend: `shared/rich-text-review.ts` keeps `serializeOuter` for `<ul>/<ol>` review units (extending the §57 centered-bold-`<p>` case), so the stored list envelope + `data-list-style` survive in the suggestion preview. Everything else stays byte-identical.

### 58.3 Verification

In-memory proof against the REAL stored `prop_73dc1cc5…` text (SELECT-only; `test-records/books-fix/inmemory-proof.log`):

| Snapshot | len | `<ul` | `<li>` | `data-list-style` | `Books` heading | `biblionumber=` | newlines |
|---|---|---|---|---|---|---|---|
| Stored proposal text (before) | 442 | 0 | 0 | 0 | 0 | 3 | 2 |
| After shared choke point (verbatim) | 984 | 1 | 3 | 1 | 1 | 3 | 1 |

Years 2021/2024/2019 and all three titles/URLs preserved verbatim; second pass byte-identical (idempotent). Rubric field of the same proposal byte-identical when only the reference entry is passed (cross-field isolation).

One **full-mode** replay (blank instruction, Scope defaults, references among targets) on the repro draft: job `30846b6c788a9953e366b463` → `done`, new proposal `prop_86611bf1b67ff4ed11c89abd` (9 groups). Its references cell: `len 742 / <ul 1 / <li 2 / data-list-style 1 / Books 1 / biblionumber 2`. PROPOSED `1 → 2` (the only DB change). Old `prop_73dc1cc5…` bytes **identical**, `updatedAt` still `2026-11-19 09:57:21.007`; draft `updatedAt` still `2026-11-19 09:56:09.213`, references field still empty. NO Accept/Reject/Apply/dismiss clicked. Playwright (`test-records/books-fix/preview-verification.json` + `.png`) confirmed the new suggestion preview renders `SUGGESTED → Books → <ul data-list-style="disc"> → 2 bullets`, with Accept/Reject controls present but untouched.

**Old stored proposals are NOT rewritten.** The canonicalization is write-side only, applied to freshly generated output before persistence. Already-stored proposals keep their plain text until that field is **regenerated** — regenerate the references field (or run a fresh full generation) to obtain the canonical Books shape. No retroactive DB rewrite was performed.

### 58.4 Gates

- Backend focused (`ai-reference-html-shape`, `ai-rubric-wrapper-fixes`, `ai-update-generation-pipeline`, `ai-citation-selection-refusals`): **118 tests / 116 pass / 2 known failures** (`Real Learning Plan fields…`, `RF01/RF02…` — both in `final2-failures.txt`), including 5 new §58 tests.
- Backend full `node --test "tests/*.test.js"`: **1716 tests / 1671 pass / 38 fail / 7 skip**; failure-name diff vs `test-records/retest-r12/final2-failures.txt` = **ZERO new / ZERO missing** (verified against a HEAD baseline run).
- Backend eslint on changed files: 12 errors, all byte-identical at HEAD (verified via `git show HEAD:` + `--stdin`) → **0 new errors**.
- Frontend: `pnpm exec tsc --noEmit` exit 0; focused vitest 2 files / 11 tests passed (incl. the new §58 `<ul data-list-style>` preview regression); eslint on touched files exit 0 (shared file is outside the frontend base path → 0 errors).

Commits: `fix(ai): canonicalize references in full-mode generation output`, `fix(ui): preserve list envelopes in rich-text suggestion preview`, `docs: record full-path books canonicalization (§58)`. Artifacts: `/tmp/opencode/books-fix/` copied to `test-records/books-fix/`. Replays used: **1**.


---

## 59. Mode-sweep consistency matrix — HALTED at R6b (2026-11-19, worktree HEAD `8862de77a8b57409e9e5553805204b1ee98eb948`)

Charters: prove every generation mode stores the canonical Books/rubric shapes. DB `syllabus_catalog_prod_clone_20261103`; backend :5000 / frontend :3000; cookies refreshed with the `refresh-login.mjs` pattern (`Cookie:` header, never `-b`). Raw artifacts `test-records/mode-sweep/`.

### 59.1 Halted matrix (verbatim from `test-records/mode-sweep/RESULTS.md`)

| # | Path | Terminal | Verdict |
|---|------|----------|---------|
| R1 | Full chunked, empty refs | done | PASS — `prop_00fd3603…` len3074 / ul1 / li11 / data-list-style1 / Books1 / newlines1; 4 rubric tables / 24 th / 28 center; preview PASS |
| R2 | Auto + single-section instruction | failed / `GENERATION_FAILED` / `full_mode_conflict` | RUN-PASSED-WITH-DESIGNED-CLARIFICATION |
| R3 | Dropdown 1 section (assessment) | done | PASS — rubric 4 tables / 24 th / 28 center; preview PASS |
| R4 | Dropdown 3 sections | done | PASS — rubric contracts; **apply #1 HTTP 200**; export 4 tables centered |
| R5 | Auto + 3 sections named | failed / `full_mode_conflict` | RUN-PASSED-WITH-DESIGNED-CLARIFICATION |
| R6 | Segment refs + selected books (1st) | failed / `INVALID_GENERATION` (duplicate gate) | RUN-PASSED-WITH-DESIGNED-CLARIFICATION |
| R6b | R6 rerun, non-duplicate books | done | **FAILED — contract #1** |
| R7 | Full + books | — | ANALYZED-NOT-RUN (halted) |
| R8 | Revision-style edit (ops mode) | — | ANALYZED-NOT-RUN (same gap as R6b) |
| R9 | Multisection dropdown + books | — | ANALYZED-NOT-RUN (halted) |

Runs used: 8/10. STOP rule fired; no fixes, no commits, no deploy in that round.

### 59.2 FAILURE EVIDENCE — R6b, contract #1 (verbatim)

Job `35ed5f922ab19594060ed83e`, proposal `prop_3111c2d60b74c87ad6899a8e`, group
`targetSection=suggested_additional_references`, `operation=REFINE`. Persisted
`groups[0].changes.values[0].value.text`: the three Sharma/Rangisetti/Shin citations as newline-joined PLAIN text —
`len=499, newlines=4, <ul>=0, data-list-style=0, <li>=0, <strong>Books</strong>=0`.
Byte-for-byte the §58 defect shape. Preview: `strongBooksCount=0`; no canonical `<ul data-list-style>`.
Root cause (analysis only): the bounded operations engine (`ai.service.js:1238-1275`,
`runAuthorizedUpdatePath`/`runBoundedPhase`) returns before both existing normalization gates and writes
`changes.values[].value.text` verbatim.

### 59.3 Attempted fix (reverted) — contract 4 regression

`test-records/sweep-fix/STOP-REPORT.md` / `attempted-fix.patch`: a first adapter
(`normalizeOperationGroupsFormatting`) made GENERATION canonical (V1 proposal `prop_3c16f32e…`:
ul1/li3/Books1) but **apply failed HTTP 409**:
`"A new bibliography entry violates the selected catalog policy or cannot be resolved. Select verified sources within the request constraints."`
Root cause (offline A/B, real Prisma client): the value had INSERT/APPEND semantics — canonical HTML appended
onto a 13-reference plain cell → MIXED cell → `citationLinesFromReferenceText` collapsed the whole `<ul>` into
ONE unresolvable line. R1's whole-canonical cell PASSES the same policy (11 clean lines) — canonical storage per se
is policy-compatible; the mixed cell is not. Fix reverted; patch preserved as evidence.

---

## 60. Consolidation — "one approach": whole-cell ops canonicalization + dual-format extraction (2026-11-20, deployed)

User directive: "make ALL generation paths store the same canonical HTML for books/references, and make the
save-time citation checker read canonical HTML." Implemented as a single normalizer plus a single consumer rule.

### 60.1 Implementation (file:line and why)

- `backend/src/modules/ai/references/citation-matching.js:11-71` — `citationLinesFromReferenceText` is now the ONE
  dual-format extractor: canonical HTML → one line per `<li>/<p>` (author/title/year/URL preserved); plain cells →
  byte-identical pre-§58 split; mixed/escaped cells → both legacy and canonical lines. All ~50 existing call sites
  (apply-time policy `citation-policy.js:72-86`, planners, binders, dedup/reuse) inherit the contract with no edits.
- `backend/src/modules/ai/references/reference-html.js:181-198` — `canonicalizeWholeReferenceCell(text)`:
  canonicalizes a whole cell from ANY shape (plain / canonical / mixed) through the §51 F0 writer
  `appendBooksToReferences("", lines)`; an already-canonical cell is byte-identical (idempotent); each citation
  line becomes one `<li>` with URL/year/title bytes preserved inside the item text.
- `backend/src/modules/ai/generation/reference-postprocess.js:86-146` — `normalizeOperationGroupsFormatting(groups,
  currentContents, structure)`: the third call site of the SAME gate, for the bounded path whose values live in
  `groups[].changes[].values[].value.text`. Mutually-exclusive detectors: rubric → §54/§57 wrap+center; Books-shaped
  reference → merge existing field content + additions into ONE canonical whole cell; all other fields byte-identical.
  Rich-text marks untouched; idempotent.
- `backend/src/modules/ai/ai.service.js:37,365-372` — imports and calls the adapter after
  `finalizeScopedCitationGroups` and before `createProposal` (symmetric with full `generate-chunked.js:1088` and
  segment `section-reference-postprocess.js:234`).
- `backend/src/modules/ai/generation/operation-text.js:74-92` — apply-side counterpart: an `insert_text` payload that
  is a canonical whole cell is written VERBATIM into the owner cell (`setChildren`), never escaped/appended as plain
  text (that produced the §59 mixed cell and the 409). Plain legacy payloads keep the existing append behavior.
- `backend/tests/ai-rubric-wrapper-fixes.test.js` — 12 new §60 tests (whole-cell merge, dual-format extraction,
  exact V1 409 scenario + R1 control, idempotency, prose/byte-id guard, rubric co-existence, apply verbatim write,
  export-parser sees the list). No pre-existing test asserted plain-text ops storage, so no existing assertion changed.

### 60.2 Compatibility (legacy note)

Read-time normalization (`syllabus.service.findSyllabusById`, `templates/builder/html-parse`) is unchanged — legacy
defense for pre-§58 data only. No retroactive DB rewrite. Stored PLAIN-TEXT ops proposals (including the user's
pending suggestions on `cmwndkqd80001x5sed52z5jsp`) still apply: they take the legacy plain append branch, and the
dual-format extractor reads them byte-identically. Offline real-client proof: plain value → policy PASS; V1
canonical whole cell → policy PASS (3 clean additions, not one collapsed line).

### 60.3 Gates

- Focused 4 suites: 125 tests / 123 pass / 2 known (`Real Learning Plan fields…`, `RF01/RF02…`) — zero new.
- Full backend: 1723 tests / 1678 pass / 38 fail / 7 skip; failure-name diff vs
  `test-records/retest-r12/final2-failures.txt` = ZERO new / ZERO missing.
- eslint changed files: 5 pre-existing errors at HEAD — zero new. Frontend untouched; preview renders canonical ops reference cell.

---

## 61. Sweep final matrix and deploy (2026-11-20, worktree HEAD `8862de77…` base)

Fresh generation budget 4/4 used. Full evidence `test-records/consolidate/RESULTS.md`; raw `/tmp/opencode/consolidate/`.

| Run | Mirror | Proposal | Verdict |
|-----|--------|----------|---------|
| V1 | R6b (segment ops + 3 books, TEST fixture `cmwhd5bsz0000nysekudhr3ec`) | `prop_c5a95be3f4b56d3e594c8aae` | **PASS** — canonical proposal (len4100/ul1/li17/Books1/ds1), **APPLY HTTP 200**, post-apply cell len4127/ul1/li17, export 17 list paragraphs incl. all 3 new books |
| V2 | R8 (full + revision instruction) | none | PASS — designed `GENERATION_FAILED/full_mode_conflict`; verbatim refusal captured |
| V3 | R7 (full + books, populated TEST fixture) | `prop_1ca4a51cf5c008a1ce302dd7` (5 groups) | done; loop-only changes (no books/rubric field changed) |
| V4 | R7-style combined proof (full + books, empty-refs TEST fixture `cmwnl711f00054wses1ui6xc1`) | `prop_501d1405bb86d1795e866c26` (9 groups) | **PASS** — canonical Books (ul1/li3/Books1/ds1) + rubric (4 tables/24 th/28 center) in ONE proposal |

R1–R6/R6b final resolution: R1 PASS; R2/R5/R6 designed clarifications; R3/R4 PASS + apply verified;
**R6b → RESOLVED by V1**; R7 PASS via V4; R8 PASS via V2; R9 ANALYZED-NOT-RUN (budget exhausted — the shared gate
covers all three cell shapes and all three paths, so R9 shares V4's multi-field contract argument).

Cleanup: TEST fixtures restored (populated → `archived=true`; empty-refs left as found); user draft
`cmwndkqd80001x5sed52z5jsp` untouched (`updatedAt` still `2026-11-19T13:18:33.765Z`, PROPOSED 2, archived `f`);
no user-draft generation, click, or apply. Playwright previews non-mutating (V4 `strongBooksCount=1`, one canonical
`<ul>` envelope; no Accept/Reject/Apply/dismiss click). STOP rule never fired (no run failed).

---

## 62. Formatting-by-path matrix — final cells (2026-11-20, HEAD `5c866ef3…`)

Focused round: fill the empty cells of the "formatting output-type × generation path" matrix. Only the four formatting contracts (Books canonical, rubric tables/centers, centered bold titles, preview/accept/export agreement). Full evidence `test-records/fmt-final/RESULTS.md`; raw `/tmp/opencode/fmt-final/`. 5/5 generation budget used, no contract FAIL, no source change, no fixes.

| Path | BOOKS | RUBRIC | TITLES | APPLY+EXPORT |
|---|---|---|---|---|
| full (chunked) | PASSED-live (§59 R1 / §60 V4) | PASSED-live (R1/V4 4 tables/24 th/28 center) | PASSED-live (4 centered bold titles, 0 prose) | PASSED-live (R4 apply 200 + export; V1 books apply 200 + 17 li) |
| dropdown-1 (single section) | PASSED-live (§60 V1 segment refs-only canonical; §62 F1 designed-gate attempts recorded) | PASSED-live (R3) | PASSED-live (R3) | PASSED-live (V1 apply + export) |
| dropdown-multi (2–3 sections, no books) | DESIGNED-CLARIFICATION (§62 F3 identity gate on the multisection variant) | PASSED-live (R4) | PASSED-live (R4) | PASSED-live (R4 apply #1 200 + export) |
| ops-refine (bounded REFINE) | PASSED-live (§60 V1) | PASSED-live (§62 F2: 72 REFINE cell edits; accepted cell 4 tables/24 th/28 center) | PASSED-live (§62 F2 export 4 centered bold titles, 0 prose) | PASSED-live (§62 F2 apply 200 + export 12 paras/4 table paras/4 `jc=center` titles) |
| multisection (refs + rubric + books together) | DESIGNED-CLARIFICATION (§62 F3 `4f3cd138…` citation-identity refusal verbatim) | DESIGNED-CLARIFICATION (F3 no proposal; rubric alone proven on dropdown-multi) | DESIGNED-CLARIFICATION (F3 no proposal) | DESIGNED-CLARIFICATION (F3 no proposal; V1/V4 cover other paths) |

New live proof — **F2** (job `5e7f381538acb3d1a458c37c`, proposal `prop_f38c04ec4f8a876cdc16e8c4`): segment `course_assessment_measures` + edit instruction → bounded REFINE, 72 cell-text values (no tables in the diff — the `<table>` wrappers live in the saved cell and are preserved verbatim). Preview: 4 tables, 6 centered th each, 4 centered bold titles, no Accept/Reject/Apply clicks. Apply HTTP 200 (`updatedAt 2026-11-19T18:09:50.490Z`); accepted cell `table=4/thead=4/th=24/center=28` (`cam` 10104→9349; `refs` byte-identical). Offline export probe: 12 paragraphs, 4 table paragraphs, 4 `jc=center` titles, 0 centered prose. Contracts #2/#3/#4 PASS.

Designed terminals (no proposal, verbatim in RESULTS.md): F1a `2b32794a…` integrity-validation "Formatting must select a unique phrase…" on the already-canonical cell (the §47 server-side mark class — recorded, not fixed); F1b `e105278e…` subject-mismatch "different subject than \"Introduction to Computing\""; F1c `252fb84f…` and F3 `4f3cd138…` citation-identity refusals for invented `[RefId:…]` lines. All `GENERATION_FAILED`, `requiresClarification=false`, no 500s, no transport retries, no formatting-contract violation.

DB deltas: TEST `cmwhd5bsz0000nysekudhr3ec` unarchived for the round, restored `archived=true`; only F2 apply mutated it (APPLIED 2→3, `updatedAt` bumped once). TEST `cmwnl711f00054wses1ui6xc1` unchanged (all its runs failed pre-proposal), left `archived=false` as found. User draft `cmwndkqd80001x5sed52z5jsp` untouched (`updatedAt 2026-11-19T13:18:33.765Z`, PROPOSED 2/APPLIED 1 identical). Sanity gate: focused `ai-rubric-wrapper-fixes` 30/30 pass, unchanged. **NO VPS deploy** — records/docs only; production already runs this source at `5c866ef3`.

---

## 63. Reformat verification (#1) + already-satisfied outcome (#2) + entity note (#3) — 2026-11-20, HEAD `727654f0…`

Full evidence `test-records/round63/RESULTS.md`; raw `/tmp/opencode/round63/`. DB `syllabus_catalog_prod_clone_20261103`; TEST fixture `cmwhd5bsz0000nysekudhr3ec` temporarily unarchived for every run and restored `archived=true` each time; user drafts untouched. Cookies refreshed before every run (`Cookie:` header, never `-b`). Phase 1 = 4 runs, Phase 2 = 1 run.

### #1 — user challenge: "reformatting books works and is not rejected at all"

Reconstructed F1a (job `2b32794a…`) instruction verbatim: **"Suggest additional references using the selected books for this networking course."** — `mode=segment`, key `suggested_additional_references`, 3 selected books, `exclusiveBooks=true`, on the already-canonical 4127-byte cell. It is an **add-style** instruction, not a reformat instruction.

| Run | Path | Terminal (verbatim abridged) | Verdict |
|---|---|---|---|
| R1a | exact F1a, same fixture state | `failed`/`GENERATION_FAILED` — "Generated update failed integrity validation: Group \"group_1\" could not be applied to the saved content: Formatting must select a unique phrase in the supplied text.." | **CONFIRMED-REFUSAL** (exact reproduction, 0 groups) |
| R1b | segment refs, "Restyle the references in proper format." | `done` — proposal `prop_33c2aa6e9e93ceb260e89caf`, 1 REGENERATE group, canonical Books `ul1/li9/Books1/ds1` | **WORKS** (no refusal) |
| R1c | full mode, same reformat wording | `failed`/`GENERATION_FAILED`, `full_mode_conflict` clarification — references-only change chosen with full regeneration | **PATH-DEPENDENT** (designed mode-conflict guard, not the formatting-integrity refusal) |
| R1d | segment refs, bounded REFINE wording | `failed`/`INVALID_GENERATION` — "Already present: the existing lines. Still not added after repair…" | **PATH-DEPENDENT** (designed already-present/partial-fulfillment gate) |

**Overall verdict: PATH-DEPENDENT / instruction-dependent.** The user's memory is **confirmed for genuine reformat requests** (R1b produced a canonical proposal with no refusal). F1a's refusal reproduces verbatim (R1a) but is an artifact of its specific **add-style** "Suggest additional references…" instruction on an **already-canonical** cell — not a product defect in reformatting books. **Direct answer:** reformatting books *does* work; the safe phrasing is a direct reformat instruction ("Restyle the references in proper format." / "Format the books list properly.") with the references section in scope (segment mode). Avoid add-style instructions on already-canonical cells. No source change was made for #1.

### #2 — ALREADY_SATISFIED outcome (approved; implemented, gated, live-verified)

- `backend/src/modules/ai/generation/already-satisfied.js` (new): `detectAlreadySatisfied()` reuses `resolveCitationRegistry()` + `citationLinesFromReferenceText()` (both canonical-HTML and legacy plain-line cells) to detect when ALL requested books are already cited in ALL target sections; returns `null` on partial/not-cited/unresolvable so existing propose-the-remainder and refusal paths are byte-identical. `alreadySatisfiedError()` → `AppError` with `reasonCode="ALREADY_SATISFIED"`.
- `backend/src/modules/ai/ai.service.js:1233`: throws before either engine runs when the add request is already satisfied. Uses the existing `reasonCode` terminal channel (`ai.controller.js:93-101`, `jobStore.publicView`); no new status/message channel. No proposal, no apply.
- Frontend threads `reasonCode` from the poll action through the hook, layout assistant and panel into `GenerationStatus`, which renders a neutral `role="status"` card (no destructive `role="alert"`, no action buttons) and emits a neutral toast; all other reason codes unchanged.
- Message: "Already satisfied: 3 requested books are already cited in suggested_additional_references. No changes were needed."
- Tests/gates: 7/7 backend unit; focused 130/132 pass (2 pre-existing baseline failures, 0 new); full backend 1685/1730 pass, 38/38 baseline failures match (0 new / 0 missing); backend eslint 0 issues; frontend `tsc` exit 0, focused vitest 6/6, eslint 0 errors (2 pre-existing warnings).
- Live (job `d051d03cf71e60a6fc951e0a`): `reasonCode=ALREADY_SATISFIED`, 0 groups, no proposal, PROPOSED count unchanged 5→5; Playwright `R2a-live-card.png` shows the neutral card (`role="status"`, 0 `role="alert"`, 0 Accept/Reject/Apply buttons). Fixture restored. Normal add path unaffected (detection returns `null` → unchanged engines).

### #3 — entity convention note — **CLOSED**

Stored syllabus content intentionally keeps HTML entities such as `&amp;` in imported baselines and generated/proposed cells. This is correct by convention: browsers, the rich-text editor, and the export builder render/decode entities properly at display time. Refusal/clarification text is decoded **at the message level only** (the §44 D2/D3 choke point), so human-facing messages never show raw entities. Decoding entities in **stored** HTML would corrupt imported baselines and break byte-exact preservation/render, so it must not be done. No defect; no code change.

---

## 64. Operations-shaped proposals could not be rendered in the AI review panel — 2026-11-20

Full evidence: `test-records/b4/RESULTS.md` (raw `/tmp/opencode/b4/`, cookies excluded). DB `syllabus_catalog_prod_clone_20261103` verified; HEAD `5d1f4343` at round start; TEST fixture `cmwhd5bsz0000nysekudhr3ec` temporarily unarchived and restored; user drafts untouched. Phase 1 = 1 generation run, Phase 3 = 2 runs.

### Defect (user-visible, verbatim)

A bounded REFINE generation (job `44098d659f1ff4af54c766da`, proposal `prop_fca787c0206d92452d61d07a`, 1 group / 72 cell edits) produced a **countable but unreviewable** proposal. After reload the UI showed badge **"Review 1"**, SAM panel **"1 section suggestion ready"**, **"Review sections"**, **"Accept all (1)"** — navigation reached the target section, but **zero diff cards, zero Current/Suggested cells, zero Accept/Reject field buttons** (`panelCount 0`, 0 console errors). DOM + screenshot: `PHASE1-OPS2-preview.{json,png}`.

### Shape mismatch (file:line)

Backend stored `group.changes = { values:[{ operationId, value }] }` (72 string cell edits; the whole-cell variant uses `{ text, marks }`), with per-edit DOM paths in `group.metadata.operations[].location.before.path`. The review UI only understands the standard field-key preview (section string or loop-row array). Chain: `use-draft-syllabus-ai.ts:69-70` assigned the raw object → `hasAiContentChanges` (`ai-field-content.ts`) treats non-arrays as changed, so the section survives into `pendingAiByKey` (badge counts it) → `draft-section-helpers.ts:65-105` passes the object as `pendingForSection` → **`variable-section-editor.tsx:36` requires `typeof pendingForSection === "string"`**, so it renders the ordinary editor instead of `SectionAiDiff`. All consumers enumerated in RESULTS.md (hook, pick/merge mappers, section bindings, diff renderers, badge/banner, fetch-pending, apply action).

### Chosen boundary: ONE frontend adapter (Option B), why

`deriveSuggestionPreviewFromProposal` (`use-draft-syllabus-ai.ts:48-58`) now delegates to the single pure utility `toReviewChanges()` (`frontend/src/modules/syllabus/utils/mappers/ai-proposal-review.ts`). Both consumers — reload hydration and the in-session poll fallback — flow through that wrapper. Option A (backend pending-endpoint adapter) was rejected: it would leave the in-session consumer broken, would need current draft contents and duplicated operation application in the backend, and the apply path is already structurally independent of the client payload (`apply-ai-update.action.ts` sends only `proposalId`/`groupIds`; the backend reads the DB row). The adapter is presentation-only and cannot mutate the stored proposal.

- `applyOpsToSectionHtml(currentHtml, values, operations)` writes each value into the parse5 tree at its saved path and serializes the whole suggested section; whole-cell `{text}` values are used verbatim; unresolvable values are skipped; multiple groups on one section accumulate over one parse. Offline proof: OPS1's 72 values reproduced the backend's own `result.suggestion` **byte-for-byte (9333 chars, 72/72 applied)**.
- All standard/legacy shapes pass through byte-identically (verified by unit test: string, row array, APPEND/newRows, legacy object).
- **Count rule (unchanged):** "Review N" counts reviewable **sections**, as for standard proposals. The 72-cell ops proposal is one card containing up to 72 before→after cell diffs (collapsed by the existing rich-text diff renderer; no per-cell count inflation).
- Files: new adapter utility + new 8-test unit file + 1 component test in `ai-operation-review.test.tsx`; `use-draft-syllabus-ai.ts` wrapper delegation and two call sites now pass `form.getValues("contents")`. No backend, schema, config, ai_config or migration change.

### Live proof + apply compatibility

After the fix the same proposal rendered grouped rubric cells with red CURRENT / green SUGGESTED per cell (130 diff panels, badge `Review 1`, `Accept` + `Accept all (1)`, 0 console errors — `PHASE3-OPS-preview.{json,png}`). Clicking field "Accept" applied it end-to-end: badge reverted to `SAM`, diff panels 0, editor shows applied content; DB proposal `APPLIED` with `appliedGroupIds ["group_1"]`, draft `updatedAt 2026-11-20T14:00:07.715Z`, CAM cell 9333 chars (= backend suggestion); direct apply replay returned **HTTP 200** "AI update already applied." A standard proposal (STD1 `prop_de86dada6d8f6b00012f408c`, REGENERATE, string changes) rendered exactly as the §63 R1b baseline: badge `Review 1`, `Accept` / `Accept field` / `Accept all (1)`, 4 review panels, `strongBooksCount 1`, `listEnvelopes 2` (`PHASE3-STD-shapes.json`). An OPS2 refine replay honestly refused (`INVALID_GENERATION`, no proposal). User draft `cmwox7n08000hlasezq433nj4` unchanged (`updatedAt` = `createdAt` `2026-11-20T11:53:36.824Z`, proposal untouched).

### Gates

Focused backend 125 tests / 123 pass / 2 known baseline failures (zero new); full backend 1730 tests / 1685 pass / 38 fail / 7 skip, failure-name diff vs `final2-failures.txt` **0 new / 0 missing**; frontend `tsc` exit 0; focused vitest 2 files / 21 tests green; frontend eslint 0 errors (2 pre-existing warnings byte-identical at HEAD); full frontend vitest 252/253 (only the known `topic-sdgs` failure). No backend files changed.

---

## 65. Grading-field normalization proof — closed as latent, no code change (2026-11-20)

Read-only proof round (≤2 generation runs), HEAD `87792e8a`. Full evidence `test-records/grading-proof/RESULTS.md`; raw `/tmp/opencode/grading-proof/`. DB `syllabus_catalog_prod_clone_20261103`, TEST fixtures only; user drafts untouched. **No source change, no VPS deploy.** This section records the answer to a user challenge and closes it — it does not change any code.

### User challenge (verbatim)

> "how come it isnt normalize is that really proven?"

### Answer — normalization is path-dependent; the claim is true only at the write layer

Layer truth table:

| Layer | Wrappers | Centering | Notes |
|---|---|---|---|
| **Write** (segment/chunked/bounded-ops) | **No** | **No** | `grading_system`/`grading_computation` match neither detector; deliberately skipped |
| **Read** — `normalizeContentsTableWrappers` (`syllabus.service.js:44-59`, called `:705`) | **Yes** (conditional: only orphan `<thead>/<tbody>/<tr>`) | **No** | recurses through all string leaves, incl. `grading_system` `criteria` cells; wraps only, never centers |
| **Export** — `parseHtmlToParagraphs` (`html-parse.js:254`, `ensureTableWrappers` at `:295`) | **Yes** (conditional, unconditional call on any string) | **No** | no centering anywhere in this path |
| **Preview** (proposal review) | **No** | **No** | byte-identical pass-through; `parseFragment(suggested)` parses stored HTML as-is |

### Code facts (quoted in RESULTS.md)

- Rubric detector requires name matching `/rubric|assessment_measures/` **and** a `<table>` or `|` in the template example (`reference-postprocess.js:64-84`) — grading fields match neither.
- Comment at `reference-postprocess.js:69-70` says grading fields are **deliberately skipped**: no table example, so no rubric/reference branch fires.
- `grading_system` is a loop/array value, so the string gate at `reference-postprocess.js:67` skips it even if a detector matched.
- Ops adapter at `reference-postprocess.js:114-117` handles only string / `{ text }` whole-cell values, **not** `{ criteria }` row objects, so loop sub-cells are skipped too.

### Live proof (existing data + ≤2 generation runs)

- Existing fixture `cmwhd5bsz0000nysekudhr3ec`: `grading_system` = 4 row objects of `<p><strong>` titles + centered percentages, **0 tables**; `grading_computation` = formulas, **0 tables**. No historical model-emitted tables in grading fields.
- Live `grading_computation` run blocked **pre-flight**: `UNSUPPORTED_OPERATION` — "One of the selected sections is managed or AI editing is disabled. Select editable content." Cause: `valueSource:"grading"`, `locked:true`, `aiConfig.enabled:false` (`"grading"` is in `NEVER_AI_SOURCES`, `ai-template-schema.js:139-145`). No model call, no proposal.
- Live `grading_system` run with an explicit rubric-table instruction (job / proposal `prop_ccee352de9256742b8005f50`, 1 `REGENERATE` group, only `criteria` writable) stored **0/0/0/0/0/0** counts (`<table>/<thead>/<tbody>/<th>/<td>/center`): the model emitted plain `<p><strong>` paragraphs. No orphan fragment was produced, so no gap was exercised live.

### Verdict — LOW / latent, not a live defect. No code change.

The literal claim is correct for the write path, but "not normalized at all" is overstated: read and export apply `ensureTableWrappers` generically (wrappers yes, centering no). A user-visible failure would require the model to emit an orphan table inside a grading cell, which was **not observed** in two attempts. Deferred hardening (only if ever needed — not done): a loop-row adapter applying `ensureTableWrappers` + `normalizeRubricTableAlignment` to each `criteria` string; do **not** widen for `grading_computation` (AI-locked → dead code); preview repair is YAGNI (read/export already cover the persisted draft).

Evidence: `test-records/grading-proof/RESULTS.md`.

---

## 66. Week-gap targeted discovery fix — deployed (2026-11-21)

Feature commit `0ddeae88`, parent `20469ea5`. Full report and raw artifacts: `test-records/week-gap-fix/REPORT.md`. User draft `cmwox7n08000hlasezq433nj4` was never touched; only the named `WEEKGAP TEST …` clone and the archived IT 1211 fixture were used, and both are archived again.

### Root cause (from §week8 report; not re-diagnosed)

Catalog-assisted full generation (`catalogAssisted = Boolean(options.catalogAssisted) && !options.selectedBooks`, `topic-citation-planner.js:612`) sets `phases = []` (`:767`), skipping per-week discovery completely. Only model proposals plus one fixed replacement from the generic retained pool are judged (`:744-760`), so Week 8's empty mapping ends as `no_supported_evidence` (`:1039`) and is written as `""` (`:1154`). Offline `discoverCandidates()` returned 43 candidates including four ethics books that would pass; none were ever retrieved. Secondary diagnostics gap: `searchStats`/`draftLookups` were not persisted in proposal metadata.

### Design (same grader; bounded; no prompt/config/migration change)

After the proposed/replacement rounds and before gap classification, each instructional week still in the exact `no_supported_evidence` state gets **one** week-scoped `discoverCandidates()` call using its collapsed week phrase and course context. Top-K survivors are filtered by the existing source-tag, publication-year, excluded-id/title, bibliography-identity and exclusivity gates, then replayed through the **same** `reviewRetainedRound`/`decide()` assessor in a per-week isolated stage (no cross-fill). CARE/orientation/mapping-less rows are outside `active`; the fallback also requires `classification === "instructional"` and a substantive topic. No supported week is searched again; a failed or timed-out search leaves the original honest gap untouched; an aborted request propagates.

Key code: `topic-citation-planner.js:69` (env reader), `:473-561` (`weekgap` round in the shared reviewer), `:788-918` (bounded fallback), `:1108` (summary), `:1342,1352` (events). Diagnostics flow through `reference-postprocess.js:933,1019,1030`, `fresh-generation-proposal.js:51,83`; `plan-topics.js:290` keeps the new working key out of row-context fingerprints.

### Caps, kill switch, rollback

`REFERENCE_WEEK_GAP_DISCOVERY` (default `true`; `"false"` = byte-identical legacy output, zero calls), `WEEK_GAP_MAX_WEEKS=3`, `WEEK_GAP_TOP_K=3`, `WEEK_GAP_TIMEOUT_MS=8000`, `WEEK_GAP_TOTAL_BUDGET_MS=20000`. Any numeric cap `0` disables exactly like the flag. Env is read per call. Rollback: set the flag false (or a cap to 0) and restart, **or** revert `0ddeae88`. Diagnostics `weekGapDiscovery: {enabled, weeksAttempted, candidatesAdded, elapsedMs, timeouts, skippedReason}` and `searchStats` are persisted in the learning-plan group metadata only on the enabled path; no UI panel added.

### Gates (verbatim)

- Focused suites: 309 tests / 306 pass / 3 known baseline failures; zero new vs clean HEAD (`comm` empty). New week-gap suite: **9/9 pass**, including a golden byte-identity test for flag-off and every caps-0 case.
- FULL backend: feature 1739 / 1694 pass / 38 fail; HEAD 1716 / 1671 pass / 38 fail; failure-name diff **zero new / zero missing** and zero new vs `retest-r12/final2-failures.txt`.
- ESLint changed files: 11 pre-existing errors on both sides, **zero new**.

### Live matrix verdicts

M1 flag OFF reproduced Week 8 empty (`no_supported_evidence`, job `1a598ced…`, 68,271 ms). M2 flag ON filled Week 8 with *The evolving landscape of ethical digital technology* (2021, campus; job `97ff1111…`, 66,270 ms). M3/M4/M8 show the fallback correctly dormant on non-catalog-assisted paths (no diagnostics, no regression; M8 with selected books has no duplicates). M5 (chunk) and M9 (IT 1211) ran the fallback with honest empties elsewhere. M6/M7/M10/M11/M12 are ANALYZED-NOT-RUN with code-path arguments in the report (pre-generation guards or already-exhausted test fixture; offline tests cover the gate). Representative apply returned HTTP 200 and the DB/PDF verbatim show the citation in Week 8; `week8-ref-12.png` is the rendered proof. 12/12 allowed submissions used.

**Time-impact gate: PASS.** M2 − M1 = **−2,001 ms (−2.9%)**, within ≤20% and ≤15 s. The default flag therefore remains **ON**; the discovery overlapped coordinated generation (8,321 ms of fallback work, 0 timeouts).

### What NOT to repeat

- Do not change prompts, budgets, grader prompts or add a new grader — the fix reuses `reviewRetainedRound`/`decide` exactly.
- Do not attach diagnostics as a plain row key without adding it to `CITATION_WORKING_KEYS` (that caused 13 transient focused failures).
- Do not weaken the exclusive/citation-policy/identity filters for discovered books; a discovered record gets no exemption.
- Do not treat the user's draft as a test fixture; clone it instead (as done here) and archive the clone afterwards.
- Do not raise `WEEK_GAP_TOP_K` or the week cap to "improve recall" without re-running the M1/M2 time gate.

---

## 67. Weekly reference spacing + URL/list default-left in export — 2026-11-21 (code + gates + live-data proof complete; deploy HELD)

Full evidence: `test-records/ref-format-fix/RESULTS.md` (raw `/tmp/opencode/ref-format-fix/`). Starting HEAD `c8a9bb39`; DB `syllabus_catalog_prod_clone_20261103`; TEST fixtures only, user draft `cmwox7n08…` untouched; pre-existing dirty tree untouched; frontend source untouched.

### Storage writers + helper (§A)

Weekly reference cells stay **plain text**; every writer now joins entries through ONE helper in `backend/src/modules/ai/references/citation-matching.js:11-23`, exported via `references/index.js`:

```js
const REFERENCE_CELL_SEPARATOR = "\n\n";
function joinReferenceLines(lines) {
  return (Array.isArray(lines) ? lines : [])
    .map((line) => String(line ?? "").trim())
    .filter(Boolean)
    .join(REFERENCE_CELL_SEPARATOR);
}
```

Converted call sites: `topic-citation-planner.js:1212,1300,1312` (cell + both hashes), `topic-citation-bindings.js:189` (validator fallback join), `reference-postprocess.js:711,1274,1355,1414`, `operation-run.js:397`. No extractor/normalizer or non-reference join was changed. `citationLinesFromReferenceText` already ignores blank lines (2→2 for `\n` and `\n\n`), so dedup/apply/identity are unaffected. `citationCellHash` hashes the exact cell string — writer and validator therefore share the helper; hash consistency is mandatory and pinned by tests. Stored content/hashes are NOT migrated or rewritten.

### Rendering + export alignment precedence (§B)

`A\n\nB` → `parseHtmlToParagraphs` yields 3 paragraphs with an empty middle → visible blank line in editor and export. Read-time boundary is `docbuilder.js:58-92`: a paragraph with `https?://` in its runs, or a list/hanging indent, defaults to `jc:"left"`; everything else keeps the historical `both`. The old `paragraph.jc === "both" && fallback === "left"` demotion was narrowed to `&& isList`, so an explicit `text-align: justify` is **never** silently converted to left. Final precedence: explicit inline alignment > configured `defaultAlignment` > left (URL/list) / both (other). One builder serves DOCX and PDF; block scalars and loop cells both go through it. Field-level config, the global default, stored content and hashes are untouched. **Scope is export only** — the editor CSS default may remain justified (browser justification does not letter-space unbreakable URLs the way OOXML/Word does). Explicit user alignment (left or justify) still wins in both editor and export. Rollback: revert the single code commit; no persisted state to unwind.

### Existing-content behavior

Old single-`\n` cells remain valid: extractors split/trim/drop blanks, old hashes keep matching the stored cell verbatim, and an old proposal mapping with a stored `renderedCell` still validates. Old drafts only gain the blank line when regenerated/rewritten — no backfill, no migration, no content write.

### Gates (verbatim)

- New `ai-reference-formatting-67.test.js`: 17/17 pass (helper, writer scan, hash consistency, legacy parity, 3-paragraph proof, all six alignment cases, table recursion, fill-plan `jc=["left","both","left"]`, explicit controls).
- Focused suites: 273 tests / 271 pass / 2 known baseline failures; zero new vs `final2-failures.txt` and vs clean HEAD.
- FULL backend: 1756 / 1711 pass / 38 fail / 7 skip; failure-name diff vs `final2-failures.txt` **zero new / zero missing** (identical).
- ESLint changed files: 6 errors (all pre-existing at HEAD), zero new.

Three tests were updated because they encoded the old single-`\n` **output** assumption: `ai-citation-selection-refusals.test.js` (3 retained-line cases), `ai-topic-citation-contract.test.js` (5-source cell, stub hash, fused-cell repair), `ai-update-endpoints-and-versioning.test.js` (v4 mixed-snapshot mapping citation). Legacy single-`\n` **input** fixtures were deliberately left unchanged so backward compatibility stays covered.

### Live proof + caveats

Real fixture contents through today's builder: URL cells → `jc="left"`, explicit-justify control → `jc="both"`, two real books joined with `\n\n` → 3 paragraphs / fill-plan `["left","both","left"]`, extractor parity true. Real `POST /preview-pdf` returned HTTP 200 (27 pages); `references-cell-crop.png` shows the blank line between books and an unstretched, normally wrapping URL while justified prose elsewhere stays justified. Original fixture refs byte-identical before/after; DB restored to its original four syllabi.

Four generation submissions (3 model-backed, 1 pre-flight reject) all returned `GENERATION_FAILED` / no reviewable changes; run 4 logged `additions_disallowed 3` — the documented pre-existing clone-template bibliography blocker, not a regression. No proposal was produced, so **live generation→proposal `\n\n`, live apply, and user-facing export after apply are ANALYZED-NOT-RUN** (covered by deterministic tests + the real-data PDF probe). No user-draft clicks, no applies, ≤3 model-backed generation runs.

### Deploy

**HELD — STOP RULE invoked.** Gates green, but the unexpected live no-proposal results triggered `DEPLOY … STOP RULE: unexpected result → no push, report verbatim`. Nothing pushed to `Agaseeyyy main`, no VPS deploy, no "deployed" memory write. Once explicitly cleared, push the prepared commits, FF parent `main`, then VPS: verify git HEAD, `PATH=/home/ubuntu/.nvm/versions/node/v22.23.4/bin:/home/ubuntu/.local/share/pnpm/bin pnpm build` exit 0, `pm2 restart syllabus-system`, pm2 online + healthz 200; then replace-append the §67 block to memory `projects/syllabus-system / instructor-book-selection-session7-2026-11-16` (memory_update REPLACES the whole content — read first and re-append).

---

## 68. Week-gap staged/judged diagnostics — 2026-11-21 (instrumentation only; no behavior change)

Full evidence: `test-records/weekgap-instr/REPORT.md` (raw `/tmp/opencode/weekgap-instr/`). Base `dfd5ef6f`, DB `syllabus_catalog_prod_clone_20261103`, TEST fixtures only; user drafts `cmwox7n08…` / `cmwpebpk5…` untouched. Backend only, no UI panels.

### Why

§66 persisted only aggregate week-gap counts (`weeksAttempted`, `candidatesAdded`). Because the bounded fallback stages up to K candidates per week but only `round.books[0]` is replayed (`topic-citation-planner.js:910,515`), `candidatesAdded` counts **staged**, not **judged**, and diagnostics could not show which titles were staged vs judged (the 6 staged / 2 judged case). §68 records that distinction without touching the replay.

### Schema (additive; existing fields unchanged)

```json
"weekGapDiscovery": {
  "enabled": true, "weeksAttempted": 3, "candidatesAdded": 9, "elapsedMs": 6262,
  "timeouts": 0, "skippedReason": null,
  "weeks": [{
    "weekRef": "Week 8 (5 hrs: 2 Lec, 3 Lab)",
    "topicSnippet": "<140-char tags-stripped excerpt>",
    "query": "<exact week-scoped discovery phrase>",
    "staged": [{ "bookId": "...", "title": "...", "year": 2021, "source": "CSPC_LIBRARY", "similarity": 0.71 }],
    "judged": [{ "bookId": "...", "title": "...", "verdict": "supported", "reason": "semantic_judgment" }],
    "notJudged": [{ "bookId": "...", "title": "..." }],
    "notJudgedReason": "only_first_candidate_replayed",
    "skippedReason": "assessment_budget_exhausted"
  }]
}
```

`similarity` / `skippedReason` are optional; `notJudgedReason` appears only when there are unjudged entries. Caps bound metadata only: **max 3 weeks, max 5 entries each**. The verdict/reason comes from the SAME reviewer decision already made for the first candidate — no new assessment, call, cap, prompt or ranking change. Kill switch unchanged: `REFERENCE_WEEK_GAP_DISCOVERY=false` (or any cap `0`) emits nothing new (byte-identical).

### How to read it

- `staged ≥ judged` always; `staged == judged + notJudged` in the common case. A `judged[].verdict` of `unsupported` with a readable `reason` means the first staged book was reviewed and refused; the `notJudged` titles are the candidates that were staged but never replayed.
- **Proposal:** `proposal.groups[].metadata.weekGapDiscovery` on the `learning_plan` group (same `citationDiagnostics` path as §66; `stripRowReferenceMetadata` keeps it out of saved content; `citationDiagnostics` is already in `CITATION_WORKING_KEYS`, so no §66-style desync).
- **Terminal / FAILED runs:** the same object is emitted as `week_gap_diagnostics` and persisted by the controller as `job.weekGapDiagnostics`, exposed in the job poll JSON (`publicView`) for both `done` and `failed` runs. A run that fails after planning still carries the payload. The human-readable `citation_reuse` event is unchanged.

### Gates (verbatim)

- New unit suite: **14/14 pass** (3 staged / 1 judged with ids, titles, reasons and `notJudgedReason`; size caps; flag-off emits nothing; diagnostics stripped from stable output; FAILED-run stub carries the payload).
- Golden byte-identity vs clean HEAD worktree: `diff` exit 0, sha256 `860f5b85…`, 4467 bytes both.
- Focused suites: 356 / 352 pass / 4 known baseline failures → zero new.
- FULL backend: instrumented 1761 / 1716 / 38 fail vs clean HEAD 1756 / 1711 / 38 fail; failure-name diff vs HEAD and vs `final2-failures.txt`: **zero new / zero missing**.
- ESLint changed files: 1 error (`no-unsafe-finally`) pre-existing at HEAD (line shifted only) → zero new.

### Live proof

One refined generation run on TEST fixture `weekgap_instr_it101_20261121` (full, catalog-assisted, no selected books): job `be8449e3e6a12e6bf6d72cfd`, `done`, 60,841 ms. Three weeks each showed `staged 3 / judged 1 / notJudged 2` with readable titles and `notJudgedReason: only_first_candidate_replayed`; proposal metadata and the terminal poll field carried byte-equal payloads. No applies; fixture archived after the run. Full verbatim JSON in the report.

### Deploy

Automatic via GitHub CI/CD on push to `Agaseeyyy main` (user-established pattern). Verify on VPS: HEAD, pm2 online, healthz 200; if CI/CD does not complete within ~10 minutes, report — do not manually build/restart unless the established pattern requires it.

### What NOT to repeat / next step

- Do not change the replay, K cap, assessor, prompts or ranking under this section — that is a separate behavior change with its own golden/failure-name diff.
- Do not expose the payload in saved content (keep it in group metadata / job state only).
- **Next analysis step:** complete the top-K replay (judge all staged candidates, not just `round.books[0]`) now that the staged-vs-judged evidence quantifies the missed set; gate it as its own behavior round. → Done as §69 (HELD; see below).

---

## 69. Week-gap top-K replay completion — 2026-11-21 (HELD: time/cost gate failed, NOT deployed)

Full evidence: `test-records/weekgap-topk/REPORT.md` (raw `/tmp/opencode/weekgap-topk/`). Base `be5825f7`, DB `syllabus_catalog_prod_clone_20261103`, TEST fixtures only; user drafts `cmwpebpk5…` / `cmwox7n08…` byte-identical. Backend only.

### Root cause

§66 stages K=3 per week but the replay passed only `book: round.books[0]` into `reviewRetainedRound`, whose `candidates = [fixed.book]` made `roundLimit = fixed?.limit ?? 1` inert beyond 1. That is the older **replacement-round** contract ("one judgment per claim, never a shortlist") reused unchanged by §66 — an integration oversight, not a week-gap policy. §68 proved the shape: `staged 3 / judged 1 / notJudged 2`, `notJudgedReason: only_first_candidate_replayed`.

### One-line behavior change

The week-gap replay now consumes the **full staged top-K** (`fixed.books`) through the **same** `decide()` assessor, evidence builder, dedup/cache, filters, `roundLimit` and per-week isolation; replacement/proposed rounds and all caps, prompts and ranking are untouched.

### Diagnostics update

`judged[]` lists every assessed candidate (verdict + reason); `notJudged[]` only candidates actually skipped by the shared allowance/cap, with `notJudgedReason: assessment_budget_exhausted` (or `source_cap_reached`) — **never** `only_first_candidate_replayed` when all were judged. Caps stay max 3 weeks / 5 entries; fully skipped weeks list all staged in `notJudged`. Both persistence paths (group metadata, `job.weekGapDiagnostics`) are unchanged.

### Gates (verbatim)

- Unit suite **19/19** (was 14/14; +5 §69 tests; the two §68 old-behavior assertions updated).
- Golden flag-off/caps-zero byte-identity: unchanged, zero extra calls.
- Focused 15 suites: **240 / 237 pass / 3 fail**, all 3 in `final2-failures.txt` → zero new.
- FULL backend: **1766 / 1721 / 38 fail / 7 skip**; failure-name diff vs `final2-failures.txt` and vs recorded clean-HEAD `weekgap-instr/full-head-failures.txt` → **zero new / zero missing**. (A fresh worktree run was invalid — missing hoisted `zod`; discarded.)
- ESLint changed files: 1 pre-existing `no-unsafe-finally` (HEAD line 1146 → 1182) → zero new.

### Live proof (4 generation runs, TEST fixtures only)

Full/auto/catalog-assisted, no selected books, flag ON, TEST fixture `weekgap_topk_it101_20261121`: job `51ea0f8b8325c06a3c39c3fa`, `done`, **106,544 ms**; all three weeks `staged 3 / judged 3 / notJudged []` with per-candidate verdicts and reviewer reasons (Week 8: two `supported`, one `unsupported`). Week 8 references cell carried both supported citations (bibs 26268 + 29266), no duplicates/off-course books. Group metadata and terminal poll payload JSON-equal. Segment run `8bad3fc3719051c9e2bd871a` (`done`, 45,095 ms) had zero week-gap diagnostics (fallback skipped). Selected-books run `1eafd517cf9e5dd62e69de81` (`done`, 141,566 ms) showed no cross-contamination or duplicates, but without selection intent the fallback still ran — strict "fallback skipped" variant ANALYZED-NOT-RUN at the `≤4` run cap.

Assessment stats: flag OFF 3 calls / 6,584 ms model time / 11 evidence pairs; top-K 11/32 calls / 25,820 ms / 20 evidence pairs; weekgap phase 6,262 ms → 25,670 ms.

### Time/cost gate — FAILED; rollback

106,544 ms vs §68 baseline 60,841 ms = **+45,703 ms / +75%** (limit ≤20% AND ≤15s); +8 assessment calls and +19.2 s model time. Same-fixture flag-off timing is a caveat (poll cookie went stale → invalid duration). Per instruction: **code kept, `REFERENCE_WEEK_GAP_DISCOVERY` default flipped `"true"` → `"false"`** — the feature ships dormant, explicit opt-in only. **No commits, no push, no CI/CD, no VPS verification, no "deployed" claim.** HEAD remains `be5825f7`. Rollback if later enabled: set the flag to `false` and restart, or revert the planner/test changes.

**FINAL OUTCOME (2026-11-21, §70):** the §69 time gate was re-measured with a *clean same-fixture* A/B after adding bounded intra-week parallelism (§70). The old cross-run +75% comparison was superseded: the clean median delta is **−2.5% / −1.6 s → PASS**, and the feature was **DEPLOYED** with the default back to `true`. §69's HELD status is historical; see §70 for the decisive numbers and evidence.

---

## 70. Week-gap bounded intra-week parallelism + clean A/B — 2026-11-21 (DEPLOYED)

Full evidence: `test-records/weekgap-parallel/REPORT.md` (raw `/tmp/opencode/weekgap-parallel/`).
Base `be5825f7`, DB `syllabus_catalog_prod_clone_20261103`, TEST fixtures only; user drafts
`cmwpebpk5…` / `cmwox7n08…` byte-identical. Backend only.

### Verified root cause (not re-diagnosed)

§69 judges all K staged candidates correctly but **strictly serially**: one candidate per loop turn,
one awaited `decide()` (`topic-citation-planner.js:595,603,628-639`), across weeks a serial
`for...of` (`:979,998`). A 3×300 ms stub gave 923 ms serial with **no overlap, effective
concurrency 1**. The scheduler allows `MAX_CONCURRENT_CITATION_CALLS=2`
(`citation-assessment-run.js:8,77`) but the week-gap caller never exercised it.

### Change (file:line)

- `…/citation-assessment-run.js:138` — export `MAX_CONCURRENT_CITATION_CALLS`.
- `…/topic-citation-planner.js:18` — import it.
- `…/topic-citation-planner.js:632-655` — `reviewRetainedRound`, week-gap only: drain each item's
  candidate queue in waves of `Math.min(MAX_CONCURRENT_CITATION_CALLS, item.queue.length)` concurrent
  `assessNextRound` calls, `await Promise.allSettled(wave)`, then continue. `proposed`/`replacement`
  keep the original one-candidate-per-item path verbatim. All caching/dedup/filters/per-week stage and
  the shared allowance are unchanged; exhaustion leaves the rest queued → `notJudged` (no throw).
- `…/topic-citation-planner.js:882-885` — default `REFERENCE_WEEK_GAP_DISCOVERY` → `"true"` (gate
  passed). Flag off / caps 0 remains byte-identical with zero extra calls.

### Gates (verbatim)

- Unit suite **22/22** (was 19/19; +3 §70 tests: 3×150 ms overlap/bound/speed probe, per-week
  isolation under concurrency, proposed-path invariance).
- Golden flag-off/caps-zero byte identity + §69 dedup/budget/replacement assertions: unchanged.
- Focused 15 suites: **230 / 227 pass / 3 fail** — all 3 in `final2-failures.txt` → zero new.
- FULL backend (deployed default `true`): **1769 / 1724 / 38 fail / 7 skip**; failure-name diff vs
  `final2-failures.txt` and vs recorded clean-HEAD `weekgap-instr/full-head-failures.txt` → **zero
  new / zero missing**.
- ESLint changed files: 1 pre-existing `no-unsafe-finally` (HEAD line 1146 → 1206) → zero new.

### Clean A/B (decisive; TEST fixture `weekgap_topk_it101_20261121`)

| run | flag | job | duration | calls / model time | week-gap phase |
|---|---|---|---|---|---|
| A1 | OFF | `d642745a6932a6e14b1dc2a2` | 66,380 ms | 3/32 · 4,717 ms | none |
| A2 | OFF | `a6ed374c8430842714cf08ae` | 63,469 ms | 3/32 · 6,195 ms | none |
| B1 | ON | `d7c2a75db0eb176fee13c750` | 75,477 ms | 10/32 · 13,268 ms | 12,600 ms |
| B2 | ON | `7ff5e78b670961852c4e7a9e` | 64,382 ms | 8/32 · 16,307 ms | 0 ms (`no_eligible_weeks`, invalid for cost) |
| B3 | ON | `f76ad5b2788eb1279794c8ca` | 58,347 ms | 10/32 · 13,309 ms | 12,864 ms |
| B4 | ON | `1dbeaf3aa34b266729b5912f` | 63,309 ms | 10/32 · 12,574 ms | 11,491 ms |

A median 64,924.5 ms; B valid (B1/B3/B4) median 63,309 ms → **−1,615.5 ms / −2.49% → gate
PASS** (≤20% AND ≤15s). Including B2: B median 63,845.5 ms → −1.66% (also PASS). Week-gap phase
~11.5–12.9 s vs §69's 25.67 s serial (roughly halved). Caveat: total duration is dominated by
nondeterministic provider drafting (B1 vs B3 differ by 17 s on identical fixture state; B2 produced
no eligible gap week); the paired feature-phase signal is a clear ~50% reduction. Six runs = the
`≤6` cap.

### Live proof

Weeks 6–7-shaped week `staged 3 / judged 3 / notJudged []` (all three honestly unsupported → empty
cell); Week 15 `staged 3 / judged 3 / notJudged []` with all three supported and references filled
from candidates beyond top-1 (bibs 27253, 32543, 32537), no duplicates/off-course/cross-week
contamination; proposal metadata and terminal poll diagnostics JSON-equal. Identical across B1/B3/B4.

### Deploy / rollback

**DEPLOYED**: default `true`, code + records + docs committed and pushed to `Agaseeyyy main`,
automatic CI/CD, VPS HEAD/pm2/healthz verified. Rollback: set `REFERENCE_WEEK_GAP_DISCOVERY=false`
and restart, or revert the single feature commit. ANALYZED-NOT-RUN: exclusive selected-books
"fallback skipped" variant; apply/PDF probe.

## 71. Full generation consistency suite (Phase 1 + Phase 2) — 2026-11-21 (records + docs only; no code change)

Cross-path verification that generated content is byte-consistent across full-bulk, segment-bulk,
and bounded ops paths, plus explicit scope/guard probes. Live suite against TEST draft
`cmwpu9vpe0001qsse6ebwghd8` (CCCS 101 — Introduction to Computing) on DB
`syllabus_catalog_prod_clone_20261103`, frontend :3000 / backend :5000 unchanged.

### Environment / draft / budget

- Draft `cmwpu9vpe0001qsse6ebwghd8`: **empty → populated by one full apply** within this suite.
  Phase 1 started from empty learning_plan / course_outline / references / rubric (1 blank row each);
  one FINAL full/Auto blank-instruction proposal was applied ("Accept all (9)") → all 9 AI sections
  populated. Phase 2 ran against that populated draft.
- **8 Phase 1 generation runs** (E1–E7 + FINAL apply target) at the ≤8 cap; **12 Phase 2 runs**
  (P4-a1/a2, P4, P5, P7, P8-a1, P8, P1-a1, P1, P2, P9, P10) at the ≤12 cap. All terminal `done`
  except designed refusals/guards; no unintended job failure; every run within budget.
- No config, prompt, policy, migration, or code change; no other draft/user content touched.

### Consistent across paths (PASS)

Content contracts are identical across full bulk, segment bulk, and bounded ops (REFINE/REGENERATE)
paths — no path-specific drift:

| Contract | Result | Evidence |
|---|---|---|
| Canonical Books | **PASS** | `<strong>Books</strong>` + `<ul data-list-style="disc">` + `<li>` on every references group (E1/E4/E5/E7/FINAL, P4 applied draft); zero newline-only reference lines. |
| Rubric tables | **PASS** | Real `<table>`/`<thead>` with rowspan/colspan grouped headers, centered `<th>`/numeric cells (28 `text-align:center` in Phase 1; 24 `<th>` / 28 centered / 21 bold titles in Phase 2), centered bold rubric titles. |
| Weekly refs `\n\n` | **PASS** | Multi-citation cells blank-line separated (E1: 5 cells, E3: 7); zero duplicate citations within a cell. |
| No duplicates | **PASS** | 0 within-cell duplicate biblionumbers in applied draft and all proposals; no cross-week contamination on multi-section runs (E2/E3 isolated groups). |
| Preview / export | **PASS** | 0 `[object Object]` in any proposal string or rendered DOM; lists + tables render in editor and live preview; 18-page PDF export with unstretched Koha URLs; baseline console 0 errors. |
| SDG alignment | **PASS** | `SDG Focus: (4) Quality Education; (9) Industry, Innovation and Infrastructure; (10) Reduced Inequalities` retained in learning-plan rows and PDF pp.13/14; tone/ops edits did not disturb managed/SDG values. |

Applied post-apply verification: 8/9 fields byte-exact in Phase 1 (learning_plan exact on all 8 core
fields across 12 rows; only server-injected metadata differs); Phase 2 P2 10/10 ops-shaped values
present in applied course_outcomes.

### Real finding — week-level targeting not enforced (P1 / E5)

| Probe | Instruction | Observed | Verdict |
|---|---|---|---|
| **E5** (full/Auto) | "Fill in the references for Week 5." | Full **9-group regeneration**; an explicit `Week 5` outline row was materialized, but scope was not limited. | Week-level scope not honored. |
| **P1** (segment learning_plan) | "Rewrite Week 5 in the Learning Plan to focus on Digital Logic and Boolean Algebra. Do not change any other week." | Week 5 (**row 2, Weeks 4-5**) left **completely unchanged**; references added to **rows 4, 7, 8, 10** (Weeks 8, 11-12, 13-14, 17-18). | Section scope held (learning_plan only); **week-level scoping failed**. |

Generic "fill empty weekly reference cells" week-gap behavior overrode the named-week target.
Citations were still verified, single-per-cell, duplication-free; **no fabricated citations**
(`grounding_gap … No unrelated sources were added to fill a quota`). Classify as a real behavioral
finding (week-target instruction not honored), **not** a content-contract corruption and **not** a
regression (no week-level guard was ever claimed).

### Guards are wording-dependent (not regression)

Phase 1 natural phrasings did **not** trigger the pre-proposal conflict guards; Phase 2 clearer /
exact phrasings did, with correct §50 buttons:

| Guard | Did not fire (Phase 1) | Fired (Phase 2) | Classification |
|---|---|---|---|
| `scope_conflict` | E6 "Add a book to the suggested references." (learning_plan selected) → absorbed into selected section, 1-group proposal, no §50 buttons. | P9 "Regenerate the Suggested Additional References section." → `scope_conflict` + "Change selection…" / "Add … to my selection". P1-a1 also fired ("Week 5 topic" → course_outline). | **Wording-dependent, NOT a regression.** Guard is live; natural phrasing can be absorbed into the selected section. |
| `full_mode_conflict` | E7 "Only add one book to the Suggested Additional References section. Do not change any other section." → full 9-group regen, no §50 buttons. | P10 exact earlier phrasing "Restyle the references in proper format." → `full_mode_conflict` + "Continue as suggested_additional_references change" / "Continue as full regeneration". P8-a1 also fired. | **Wording-dependent, NOT a regression.** E7's long preservation clause was classified as whole-document evidence, bypassing the narrowing check. |

Consider natural-phrasing scope recognition as a follow-up; no guard behavior was changed this round.

### Books / duplicate / neutral outcomes

- **Duplicate/exclusive refusals** captured verbatim (P4-a1, P4-a2): `INVALID_GENERATION` —
  "Reference additions must not duplicate existing or newly selected citations. These sources are
  already present: Computer Science, algorithms and complexity…"
- **One selected-book success with canonical Books** (P4): 1 ops REFINE group, Books list grows
  3 → 4 `<li>`, only the selected/verified book added; no unselected, no duplicates.
- **ALREADY_SATISFIED neutral outcome** verified (P7): `ALREADY_SATISFIED` — "Already satisfied:
  1 requested book are already cited … No changes were needed." Neutral, no proposal.
- P5 (selected book → Week 5) produced an honest `unsupported_selection` partial-fulfillment
  question (exclude / move_to_additional / include_anyway); ungrounded book not invented.

### P3 / P8

- **P3 revision — ANALYZED-NOT-RUN.** The revision flow (`create-revision-draft.action.ts` →
  `/v1/syllabus/draft/repository-jobs`) requires an **approved repository syllabus source**
  (`approval.service.js` gates `REVISION` on approved sources). An applied DRAFT is not in the
  repository, so no UI affordance existed. Code-path evidence only; no run.
- **P8 — honest "could not map" clarification** (PASS): "I could not map \"stoichiometry\",
  \"organic chemistry laboratory techniques\" to a syllabus section…", no fabrication, no proposal.
  An off-course probe (P8-a1, "Add a microbiology textbook to the Week 5 references") hit
  `full_mode_conflict` first instead of the lexicon guard — **guard-precedence note**: the
  request-strategy classifier (routed `learning_plan`) can pre-empt the off-course lexicon guard.

### DB deltas (TEST draft only; user drafts untouched)

| Phase | Metric | Before | After |
|---|---|---|---|
| Phase 1 | Global PROPOSED | 26 | 33 |
| Phase 1 | Global APPLIED | 6 | 7 |
| Phase 2 cleanup | Global PROPOSED | 33 | 26 |
| Phase 2 cleanup | Global REJECTED | 3 | 10 |
| Phase 2 apply | Global APPLIED | 7 | 8 |

- Phase 1: 7 leftover PROPOSED for Phase 2 inspection; one FINAL apply (`prop_2d1be13…`).
- Phase 2: 7 Phase-1 proposals **rejected on the TEST draft only** (full row backups in
  `proposal-backups/*.json`), PROPOSED 33→26 / REJECTED 3→10; one ops apply
  `prop_32eacd…` (P2, course_outcomes, 10 ops), PROPOSED→APPLIED, HTTP 200.
- Draft `cmwpu9vpe0001qsse6ebwghd8` populated (md5 `ee1a4b32…` → `9322412d…` →
  `564f384d…`); **no other syllabus, draft, template, or user-created content modified**.
  (Final global rows: APPLIED 8 / PROPOSED 29 / PARTIAL 1 / REJECTED 10.)

### Next step

Diagnose and fix **week-level targeting** (P1/E5) so a named week is the only week whose content
changes; consider **natural-phrasing scope recognition** so E6/E7-style instructions are not silently
absorbed. **No code changed this round** — records and this handoff only; no VPS deploy. Evidence:
`test-records/full-consistency/phase1/RESULTS-PHASE1.md`,
`test-records/full-consistency/phase2/RESULTS-PHASE2.md`, `RUN-LOG.md`,
`designed-refusals-verbatim.txt`, per-run `job-*.json` / `contract-*.json` / `proposal-*.json`,
screenshots, and `applied-syllabus.pdf` (18 pages). Live session token in `phase2/cookies.txt`
was redacted before commit; helper scripts read cookies from a local `/tmp` scratch path.

---

## 72. Week-target binding + clarification-only terminal UI — 2026-11-21 (code commit `bcc03e1f`)

### User reports

1. Selecting **learning_plan** and instructing *"reword the topic for week 3"* produced a scope_conflict
   (`targets course_outline, current selection is learning_plan`). Adding the words "learning plan" to the
   text targeted correctly; the bare topic phrase did not.
2. A true full_mode_conflict surfaced as a red failure card + Scope Auto + "Generating syllabus update …s
   elapsed" progress panel BEFORE the clarification card with its two choice buttons appeared.

### Root cause (Issue 1)

`backend/src/modules/ai/generation/request-strategy.js` (old W4 guard, former lines 493-520) built
`namedSections` from `facts.namedSections` **plus every `facts.targetWeeks[].key`**. A bare week resolves to
rows in both week-bearing tables (learning_plan and course_outline), so both were treated as instructor-named;
cross-referencing that set with the classifier's `topic → course_outline` guess made `course_outline` an
"effective target" outside the learning_plan selection. The W4 `effectiveTargets` idea existed but was never
used for full-mode routing. The `ai.service.js:993-1022` full_mode_conflict guard (added e41a1d23) is
intentional and was NOT removed.

### Root cause (Issue 2)

`getSyllabusGenerationJob` returns `ok:false` for a terminal **failed** job just as it does for a transport
error. `use-draft-syllabus-ai.ts` retried every `ok:false` up to five times (~10s), keeping `isGenerating=true`
and stale `generationProgress`; meanwhile `generationEvents` already contained the backend `failed` event, so
`GenerationStatus` rendered the red destructive alert. Only on the fifth poll were `clarificationPrompt` /
`terminalClarification` captured, at which point the clarification branch finally won. The hook also never
cleared clarification state at generation start.

### Deterministic scope binding rule (§72)

`resolveInstructionBinding()` (request-strategy.js, exported) computes the effective target ONCE from facts:

1. **Explicit section name wins.** The feature's own prose patterns (`facts.namedSections`: learning plan /
   references) are authoritative. If they are empty, a contiguous, multi-word declared section name in the
   instruction ("course outline", "course requirements") is used; single-word content roles ("references",
   "notes") never name a section this way.
2. **Week only → selected week-bearing section.** With optional "topic"/"content"/"entry" and no named
   section, bind to the one selected week-bearing section; the classifier's "topic"-driven guess cannot
   switch sections. The named week also pins the write to its resolved rows (`scopedRowIndices`).
3. **No selection → learning_plan** (where weeks live); one week-bearing table → that table; a genuine tie
   (two selected week-bearing sections, or two with no learning plan and no selection) is ambiguous and asks,
   with the existing two fix-it buttons.
4. **Full/auto mode:** a deterministic binding opens a bounded scope. `ai.service.js` suppresses
   `full_mode_conflict` only when `effectiveBinding.basis ∈ {named_section, week_selected, week_default}` and
   the instruction has no whole-document wording. Vague/no-target instructions and genuine whole-document
   regenerations keep the guard unchanged. No silent widening or narrowing.

Examples: `reword the topic for week 3` + learning_plan selected → learning_plan Week 3; `reword the course
outline topic for week 3` + learning_plan selected → scope_conflict with "change selection" / "add to
selection"; `reword the topic for week 3` in Auto → bounded learning_plan result; `regenerate the complete
syllabus` in Auto → full proposal.

### One UI state rule (§72)

- `getSyllabusGenerationJob` marks a failed JOB `terminal:true`; the poll hook stops on it (transport errors
  still retry), captures the descriptor, clears `isGenerating`/`generationProgress`/`failureMessage`, drops
  the raw `failed` event and skips the error toast; clarification state is cleared at generation start.
- `GenerationStatus` renders the clarification card as the only terminal surface when a known descriptor is
  present; plain failures are unchanged.
- Files: `generate-ai-suggestion.action.ts`, `use-draft-syllabus-ai.ts`, `generation-status.tsx`.

### Tests / gates (verbatim)

- Focused backend: `node --test tests/request-strategy.test.js tests/ai-request-facts.test.js tests/scope-week-binding.test.js` → **71/71 pass**; `PIPE-CLARIFY-01f` isolated → **1/1 pass**.
- Full backend: `node --test "tests/*.test.js"` → **1777 tests / 1732 pass / 38 fail / 7 skip**; failure-name `comm` vs `test-records/retest-r12/final2-failures.txt` → **zero new, zero missing** (final re-run after the last offline fix).
- Frontend: `tsc --noEmit` clean; focused `vitest run` (5 files) **41/41 pass**; `eslint` on touched files **0 errors** (2 pre-existing exhaustive-deps warnings on untouched lines).
- Backend `eslint` on changed files: **0 problems**.
- New tests: `backend/tests/scope-week-binding.test.js` (7 cases: week-only+LP, week-only+outline, week-only+no selection, explicit outline conflict, L5b over-match, whole-document full, ambiguous no-target), `frontend/test/generation-status-terminal-order.test.tsx` (4 cases: clarification-only, plain failure, progress suppression, busy control), plus `PIPE-CLARIFY-01f` guard-suppression test.

### Live proof (TEST fixture only; 6/6 runs)

Full evidence: `test-records/scope-ui-fix/LIVE-PROOF.md`, `job-*.json`, `ui-L4.json`, `L4-*.png`.

- **L1** PASS — segment learning_plan + bare week-3 instruction → `done`, one REFINE op on the Week 3 row, group `["learning_plan"]`, zero outline conflict.
- **L2** PASS — Auto/full + same instruction → `done` 10.4s, no full_mode_conflict, bounded learning_plan group.
- **L3** PASS — explicit course outline + learning_plan selected → failed + `scope_conflict` with requestedKeys `course_outline` / currentSelection `learning_plan`.
- **L4** PASS — UI frames: generating 1s/2s with NO red card, then clarification + both buttons with generating=false in the SAME frame; final `L4-settled.png` shows only the clarification card.
- **L5a** PASS — "Regenerate the complete syllabus." in Auto → `done`, 9-section full proposal.
- **L5b** — live false conflict exposed a generic-label over-match ("course outcomes" as content phrase); fixed offline by making `facts.namedSections` authoritative and pinned by a new unit test. No 7th run (budget 6/6). L1/L2 already prove normal bounded section instructions live.

### Git workflow invariant (user requirement)

Before pushing: **fast-forward the parent local `main` (`/home/agaseeyyy/Documents/projects/personal/syllabus-system`) to the feature HEAD, then push local `main` to `Agaseeyyy`.** Verify parent main = feature HEAD = remote main = VPS HEAD. This session did an intermediate fast-forward to `bcc03e1f` before the live runs (the dev servers live in the parent worktree); the final fast-forward/push happens after the records/docs commit.

### Caveats

- One fixture/subject (IT 101, Week 3); no breadth round.
- L5b's last fix is offline-pinned, not live-replayed (6-run cap).
- Archived fixtures are refused by the API, so a new DRAFT TEST fixture `scope_ui_fix_it101_20261121` was created in the clone DB; no user draft was modified or applied.

## §73 — GENERIC WEEK BINDING + NEUTRAL SECTION CHOICE (2026-11-21)

Commit `27a07a8d` (code+tests). This replaces §72's learning_plan default with a **generic,
catalogue-driven** rule and adds the neutral `section_choice` terminal clarification. The
LinkedUpdateCard warning and all `full_mode_conflict` / `scope_conflict` behavior stay intact.

### Candidate detection (exact)

`sectionCatalog()` already restricts to AI-enabled variables/loops with an AI-editable field.
Each entry now carries `weekBinding = fields.some(field =>
(field.semantic?.confirmed && field.semantic.role === "week_range") || field.binding === "week_range")`;
`isWeekBindingCandidate()` also accepts `editableFieldRoles.includes("week_range")`. Binding only
happens when the named week ALSO resolves to rows through that same mapped field
(`facts.targetWeeks`, `request-facts.js:42-45`). Deliberately NOT used: `hasWeekRows` (row shape),
`requirement_timeframe`, or incidental Week-N prose. The shipped template therefore yields exactly
**course_outline** (`week_range`) and **learning_plan** (`time_frame`, confirmed role/binding
`week_range`). `course_requirements` has `requirement_timeframe` and "Week 9" prose but no mapped
week field: it stays in schedule rebuilds and is NEVER a week-binding candidate.

### Rule order (`resolveInstructionBinding`, request-strategy.js)

1. explicit named section(s) from `facts.namedSections` (plus the §72 generic multi-word fallback) wins;
2. exactly one mapped candidate → use it (`week_default`), no ask;
3. multiple candidates + exactly one selected candidate → use it (`week_selected`), no ask;
4. multiple + more than one selected → `week_ambiguous` → neutral `section_choice`;
5. multiple + no selection → `week_ambiguous` → neutral `section_choice` (the §72 learning_plan
   default is removed);
6. no candidate, or no resolved week rows → `basis:"classifier"` (unchanged).

The second hardcoded learning_plan switch (former request-strategy.js:733-745) was generalized:
it only applies with no resolved week rows, a classifier basis, and exactly ONE populated mapped
candidate; a tie is never silently given to learning_plan. Row pinning still uses
`facts.targetWeeks[].rowIndices` for the resolved key. `ai.service.js:992-1004` still suppresses the
full-mode guard for bound bases (`named_section` / `week_selected` / `week_default`).

### Neutral section_choice descriptor

Backend terminal failed job: `reasonCode:"SECTION_CHOICE"`, `requiresClarification:true`,
`clarificationKind:"section_choice"`, `clarificationAction:{type:"section_choice", instruction,
options:[{key,label},…], message}`, no proposal. Message: "Week 3 exists in more than one section.
Which did you mean?" Labels come from the mapped section roles (Course Outline / Learning Plan).
Frontend: `types/ai.ts` adds `SectionChoiceAction` + choice variant; `isKnownTerminalClarification`
accepts it; `TerminalClarificationChoices` renders one button per option; `buildTerminalClarificationRerun`
fires the SAME instruction with `mode:"segment"` and `includeKeys:[chosenKey]`, preserving books
and the current draft baseline (baseUpdatedAt) through `runGenerate`. The §72 one-state rule holds:
clarification card only, no red failure/progress, buttons in the first settled frame.

### Linked-update warning retained

`LinkedUpdateCard` (generation-status.tsx:120-168) and `withLinkedUpdate` (ai.service.js:832-886)
are byte-unchanged; their adjudicators still receive only `{changed, candidates}` and remain the
post-edit alignment warning, NOT the target binder. New frontend unit test renders the warning
card with its Update/Dismiss buttons; L2/L4 group metadata carries `linkedCitationUpdates`
(`rowIndex:1`, `reason:"topic_changed"`) + a `grounding_gap` event. No apply in the 6-run budget.

### Tests / gates (verbatim summaries, logs in `test-records/generic-week-binding/`)

- Backend focused (5 suites incl. scope-week-binding + PIPE-CLARIFY-01f): **116 tests / 114 pass /
  2 fail / 0 skip**, both failures in `final2-failures.txt` → zero new.
- Full backend: **1781 tests / 1736 pass / 38 fail / 7 skip**; failure-name diff via `comm -23`
  / `comm -13` vs `test-records/retest-r12/final2-failures.txt` → **zero new / zero missing**.
- Frontend `tsc --noEmit` exit 0; focused vitest (6 files) **25/25 pass**; eslint touched files
  **0 errors / 2 pre-existing warnings**. Backend eslint changed files **0 problems**.
- New tests: `backend/tests/scope-week-binding.test.js` (11 cases: one candidate, selected one of
  two, two selected → section_choice, no selection → section_choice, explicit name wins,
  course_requirements excluded, no candidates → classifier, row pinning, whole-document control) and
  `frontend/test/section-choice-clarification.test.tsx` (6 cases: card, both option clicks, rerun
  payloads, latest-request fallback, known-kind guard, linked-update warning).

### Live proof (TEST fixture only; 6/6 runs)

Full evidence: `test-records/generic-week-binding/LIVE-PROOF.md`, `job-L2.json` … `job-L6.json`,
`ui-L1.json`, `L1-settled.png`, `L1-frame-*.png`, `L2-week3-row2.png`.

- **L1** neutral `section_choice`, both buttons, no progress/red failure in the same UI frame.
- **L2** click Learning Plan → `done`, job `728c02c4e4c8cfcd56a32c2a`, proposal
  `prop_b44be66bf7932356c1178482`, group `[learning_plan]`, one op on the Week 3 row (row 1 /
  `Weeks 2-3`), no outline change.
- **L3** click Course Outline → `done`, job `bcc9d7046090e1e4a4404f3e`, proposal
  `prop_c5ce5077489b8202a006c0dc`, group `[course_outline]`, one op on its Week 3 row.
- **L4** selected learning_plan → direct proposal `prop_9e68e1a7cc56fce7343ffccc`, no ask.
- **L5** selected course_outline → direct proposal `prop_e788e0f64ac4b8714ab2c9ce`, no ask
  (cookie refreshed mid-poll; same job re-polled, no resubmit).
- **L6** explicit course outline + learning_plan selected → `scope_conflict` control with both
  buttons, job `f8a499f0d611e63c185565f9`, no proposal.
- DB: fixture `updatedAt` unchanged, no applies, PROPOSED 3→7 (the four bounded proposals);
  user drafts `cmwpu9vpe…`, `cmwpebpk5…`, `cmwox7n08…` untouched.

### Git workflow invariant (user requirement)

Before pushing: **fast-forward the parent local `main` (`/home/agaseeyyy/Documents/projects/personal/syllabus-system`)
to the feature HEAD, then push local `main` to `Agaseeyyy`.** As in §72, the parent was already
fast-forwarded to the code commit `27a07a8d` before the live runs (the dev servers live in the parent
worktree); the final fast-forward to the records/docs commit and the push happen after this section
is committed. Verify feature HEAD = parent main = remote main = VPS HEAD, then the automatic
CI/CD deploy + pm2/health.

### Caveats

- One fixture/subject (IT 101, Week 3). L1's job id was not captured because the UI generate call
  is a Next.js server action, not a direct browser POST; the UI frame evidence stands on its own.
- L5 needed one auth refresh mid-poll (no resubmission). No apply in the 6-run budget; the
  post-apply linked-update warning is code-level/unit proven, not live-replayed.
- The ops proposal diff is not a separate inline panel in this UI build; the filled-week evidence
  is the Week 3 row screenshot plus the stored single-operation diff.

## §74 — SUBTOPIC-AWARE TITLE GATE FOR COMPOUND WEEKS (2026-11-21)

Code commits `61c0125c` + `c684af93`; records `test-records/title-gate-fix/` (`4817a9c9`). Base
`97ebe24c0e42c7878c9350be53b98b9fb857d519`. DB `syllabus_catalog_prod_clone_20261103`.

### Root cause (verified, not re-derived)

`weekRequirement()` (`topic-citation-planner.js:241-257`) collapses a week into ONE compound phrase
(`headingContext` + every academic bullet joined by `"; "`). `catalog_title` was removed at `:1177`
(and twice more in the assisted/week-gap bundle builders) and independently refused at `:364-366`
because `containsPhrase(title, wholeCompoundPhrase)` is false. The title never reached the judge;
real runs judged only `catalog_contents`/`catalog_description` and both were unsupported for the
Week 6–7 case study. A stub-model replay of the real planner returned 2 judge calls, bases
`["catalog_contents","catalog_description"]`, `sources: []`. Evidence: `/tmp/opencode/rerun-determinism/REPORT.md`,
`/tmp/opencode/week67-evidence/REPORT.md`, `test-records/title-gate-fix/offline-before.txt`.

### Gate rule (exact) and decomposition source

Keep the authored units already used to build the compound — `requirement.headingContext` plus the
deduped `requirement.topics[].text` bullet lines from `plan-topics.js` — as `topic.subtopicPhrases`
(compound weeks only; one authored unit ⇒ no subtopic list). Reuse `contentTokens`, `stem`,
`containsPhrase`, `mentionsComponent`; no new parser. For week scope a `catalog_title` is admitted
when it contains the whole compound verbatim (old rule) OR explicitly contains at least two distinct
substantive content terms of those units (`contentTokens(unit).length >= 2`; stopwords/short tokens
dropped). "Evaluating research: methodology for people who need to read research" admits
(evaluating + research); a one-token "Research", a generic "Introduction to computing" (one shared
term), and unrelated titles do not. The assessed unit stays the compound phrase: the judge still
returns `partial_component`/`full_component`. An admitted title is judged on its own verbatim span
(not merged with ToC/description); `bundle.evidence` order and the dedup fingerprint are unchanged.
Component scope and single-unit weeks keep the exact-phrase + `full_component` rule; `termGate`,
quote anchoring, verbatim containment and `include_anyway` are untouched. Deterministic gate reasons
`{bookId,basis,reason}` (`title_not_explicit`, `topic_term_absent`) now ride on the zero-match
`unsupported_selection` question/group metadata and survive reload.

### Tests / gates

Focused: 238 tests / 238 pass / 0 fail (9 suites). Full backend: 1788 / 1743 pass / 38 fail /
7 skip; failure-name diff vs `test-records/retest-r12/final2-failures.txt`: **zero new / zero missing**.
Backend eslint on the changed files: zero NEW errors; the six reported errors are byte-identical to
the HEAD baseline (four `exampleContent` `no-undef`, one `no-useless-assignment`, one
`no-unsafe-finally`) and were deliberately left alone. New test file:
`backend/tests/ai-week-subtopic-title-gate.test.js` (7 cases: compound week with one subtopic title
→ `catalog_title` judged and `partial_component` accepted; unrelated and single-token titles refused;
single-component week unchanged; component scope refuses partial; `topic_term_absent` persisted;
diagnostics survive builder/merge/reload).

### Offline proof (real draft, read-only)

`offline-before.txt` → `offline-after.txt`: judge calls 2→1, bases
`["catalog_contents","catalog_description"]` → `["catalog_title"]`, sources `[]` →
`["cmu1m3l4n05akf18klfmhrm7n"]`, status `unsupported` → `complete` with the stub
`partial_component` verdict. No write to `cmwpebpk50002llsenicbemes`.

### Live proof (TEST fixture only, 4/4 runs)

Fixture `title_gate_fix_ita315_week67` (clone of the ITA-315 research-methods draft, Week 6–7
compound topic, empty references, "Evaluating research" selected at request time). All four exact
prompt runs (`add reference citation for week 6-7 in the learning plan`) ended `done`, group
`[learning_plan]`, ONE judge call on `catalog_title` — proving the pre-gate fix live. The configured
provider returned `unsupported`/`related_only` (once with an over-length reason → `invalid_decision`),
so no verified citation was produced and the `unsupported_selection` card remained: jobs
`843bca0f…`, `d5bb0acf…`, `4464a765…`, `518df17e…`; proposals `prop_ddaf72cb…`, `prop_3a32dda6…`,
`prop_06368a0e…`, `prop_a9f7e453…`. Captured prompt replays against the same model returned
`supported/partial_component`; residual is provider variance, not a gate failure. Screenshot
`L1-live-clarification.png`; row diff empty; fixture `updatedAt` advanced only via the proposal flow.
L2/L3 controls (unrelated book/title, single-component week) are unit-proven; no budget remained for
extra live runs. No proposals applied; user drafts untouched. Full detail:
`test-records/title-gate-fix/LIVE-PROOF.md` and `REPORT.md`.

### Git workflow invariant (user requirement)

Before pushing: **fast-forward the parent local `main` (`/home/agaseeyyy/Documents/projects/personal/syllabus-system`)
to this records/docs commit, then push local `main` to `Agaseeyyy`.** Verify feature HEAD = parent
main = remote main = VPS HEAD, then automatic CI/CD + pm2 `syllabus-system` ONLINE, backend healthz
200 and frontend 200. The parent was already fast-forwarded to the code commits before the live runs
(the dev servers live in that worktree).

### Caveats

One fixture/subject; L2/L3 controls are offline-only within the 4-run cap; live L1 acceptance was
blocked by a variable provider verdict despite a correct judge input; six pre-existing lint errors.

## §75 — TITLE+EVIDENCE BUNDLE AND REASON REPAIR (2026-11-21)

Code/tests commit `925cef623c719880ba4ee26f5913090c346f481b`. Base `36983689`. Records
`test-records/bundle-reason-fix/`. DB `syllabus_catalog_prod_clone_20261103` (guarded by
`SELECT current_database()` on every connection). This section closes the two defects observed in §74's
live run 2 without changing admission tightness, verdict rules, the 350-char cap, the judge prompt/schema,
UI copy, discovery, scoring, quotas, `ai_config`, or migrations.

### Defect 1 — admitted title displaced ToC/description (fixed)

`excerptRecords()` (`topic-citation-planner.js`) returned `[title]` for an admitted week-scope
`catalog_title`, so the judge saw only the title where pre-§74 it saw `catalog_contents` +
`catalog_description`. The pure exported `selectExcerptRecords(bundle, limit, item, weekScope)` now
returns the title FIRST plus the best admissible non-title record (ToC when present, else description)
within the unchanged `SELECTED_BOOK_EXCERPT_LIMIT = 2`; limit 1 stays title-only. Order, record identity,
dedup and fingerprints are untouched; the title's own-span gate in `decide()` is unchanged. All three
call sites (`:647`, `:866`, `:1273`) use the selector unchanged, so there is no extra model call.

### Defect 2 — valid refusal misreported as provider unavailable (fixed)

`evaluate-topic-evidence.js` fed a 361-char `reason` straight into `decisionSchema.reason.max(350)`;
Zod `too_big` → `invalid_decision` → the planner marked the case `unavailable` and the card read
"provider unavailable", hiding a real `unsupported`/`related_only` refusal. Before strict validation the
raw decision now has ONLY an over-long string reason replaced by a ≤350 word-boundary prefix
(`truncateReason`); verdict, both booleans and `coverageRelation` are copied through verbatim. A distinct
`[ai/references] repaired_reason {batchId,caseId,originalLength,repairedLength,verdict,coverageRelation}`
log records the repair (lengths/codes only, no reason text), so a repair can never be confused with a
transport failure. Genuinely malformed/absent decisions still fail closed to `unavailable`, and
`callModel` exceptions still propagate.

### Proof (offline, real draft READ-ONLY)

Same driver shape as §74, real Week 6–7 row of `cmwpebpk50002llsenicbemes`, real book
`cmu1m3l4n05akf18klfmhrm7n`, exact instruction `add reference citation for week 6-7 in the learning plan`.
`offline-before.txt` → `offline-after.txt`: judge cases 1 → 2, bases `["catalog_title"]` →
`["catalog_title","catalog_contents"]`, `invalid_decision`×2 → `repaired_reason`×2 (361→349), mapping
`unavailable`/`provider_unavailable` → `unsupported`/`no_supported_evidence`, sources `[]` → `[]`.
`reason-handling-proof.json`: verdict `unsupported`, `reason`/`coverageRelation` `related_only`, both
booleans false, `explanation` a verbatim 349-char prefix, `isUnavailable: false`. Draft `updatedAt`
stayed `2026-11-21 05:35:45.967`; nothing was applied.

### Tests / gates

Focused 9 suites: **254 tests / 254 pass / 0 fail**. FULL backend: **1795 / 1750 pass / 38 fail /
7 skip**; failure-name diff vs `test-records/retest-r12/final2-failures.txt` **zero new / zero missing**
(`diff` IDENTICAL). Backend eslint on the four changed files: **1 pre-existing `no-unsafe-finally` error,
zero new** (same error on the `HEAD:` copies).

### Live proof (TEST fixture only, 2/2 runs)

Fixture `title_gate_fix_ita315_week67`, exact prompt, "Evaluating research" selected. L1 job
`68c72033ac4e81195f82cf4d` / proposal `prop_99cc2f60c17baa13b547ab3c`; L2 job
`8f79c9304de86bbe4aeb5c82` / proposal `prop_58797130a82d03b9c6ad24d8`. Both `done`,
`unsupported_selection` / `requested_addition_count_unmet` (a valid refusal — NOT `unavailable`, NOT
"provider unavailable"), **2 evidence pairs / 2 assessment calls** (1 before fix), zero
`invalid_decision`/`provider unavailable` in the backend logs, empty row diff, unchanged fixture
`updatedAt`. No proposal applied; user drafts untouched. Full detail: `LIVE-PROOF.md`.

### Expected unchanged outcome for this book

The configured provider still refuses the compound Week 6–7 scope as `related_only` for "Evaluating
research". The fix makes that refusal honest and auditable; it does not manufacture support. Instructor
should use `include_anyway` or pick a book whose ToC actually covers stakeholder needs assessment and
scholarly-work appraisal. No verdict rule was relaxed.

### Git workflow invariant (user requirement)

Before pushing: fast-forward the parent local `main` (`/home/agaseeyyy/Documents/projects/personal/syllabus-system`)
to the records/docs commit, then push local `main` to `Agaseeyyy`. Verify feature HEAD = parent main =
remote main = VPS HEAD; automatic CI/CD must leave pm2 `syllabus-system` ONLINE, backend healthz 200
(`/api/v1/book-lookup/healthz`; `/api/v1/healthz` is auth-gated → 401 without a session) and frontend
200. The parent was already fast-forwarded to the code commit before the live runs (the dev servers live
in that worktree). Final hashes and verification are recorded in `test-records/bundle-reason-fix/DEPLOY-VERIFY.md`.

### Caveats

One fixture/subject; the 361-char reason was reproduced offline and from captured §74 live evidence rather
than forced in a new live run (provider output is variable); six pre-existing lint errors were reported at
§74, of which one appears on this changed-file set; no history rewrite.
