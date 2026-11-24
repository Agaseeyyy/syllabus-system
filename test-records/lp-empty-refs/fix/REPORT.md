# §102 — LP empty references: FIX 1 (top-K judge pool) + FIX 2 (evidence handoff)

Base HEAD `a61494f8` · DB `syllabus_catalog_prod_clone_20261103` · backend :5000 / frontend :3000
Diagnosis: `test-records/lp-empty-refs/REPORT.md`. All live jobs ran against **fresh disposable
clones** (`lpfclone_l1`, `_l2`, `_l3`, `_l4it`, `_l5`, `_l6`); no proposal was applied and no
user/source draft was written (`updatedAt` of all clones unchanged). No `ai_config`, prompt,
judge criteria, migration, policy or frontend change.

## Diff (one revertible commit)

| File | Change |
|---|---|
| `backend/src/modules/ai/references/topic-citation-planner.js` | New named constant `CANDIDATE_JUDGE_POOL_SIZE = 5` (display `CANDIDATE_SHORTLIST_SIZE` stays **3**). `WEEK_GAP_TOP_K` default 3 → 5; week-gap discovery `limitPerPool` follows K; staged week-gap pool no longer flagged `shortlist_truncated`; per-stage pending bound follows K. Week-gap evidence records get the bounded addendum. Both constants exported. |
| `backend/src/modules/ai/references/evidence-bundle.js` (new) | Pure deterministic helpers: `selectBestTocLine`, `selectDescriptionWindow`, `citationLine`, `buildEvidenceAddendum`, `EVIDENCE_BOUNDS`. |
| `backend/tests/ai-lp-empty-refs-fix.test.js` (new) | 10 focused tests (FIX 1 pool/order/batching/budget/refusal/rank-4 fill; FIX 2 determinism/bounds/citation + judge handoff). |

Unchanged on purpose: judge prompt and strict criteria (`evaluate-topic-evidence.js`), the
32-call / 4-minute assessment allowance, `MAX_SOURCES_PER_WEEK = 3`, scaled cap
(`WEEK_SCOPE_BASE_CITATION_LIMIT`, `weekRowCount * 3`), bibliography 15 cap, exclusivity,
§76 title-first excerpt selection, §76 slot basis and dedup fingerprints, §79 Week-17
retention, CARE exclusion, multi-book partial success, and all non-week-gap paths
(byte-identical legacy/golden contracts kept green).

## K value + judge-call budget

- **`CANDIDATE_JUDGE_POOL_SIZE = 5`** (was effective 3 via `WEEK_GAP_TOP_K`); tunable by env
  `WEEK_GAP_TOP_K`, revert by deleting the constant line (one commit revert restores 3).
- All 5 staged candidates are judged **in ranked order** through the existing batched judge
  path: `assessmentRun.assess()` batches 2 concurrent cases into one `evaluateTopicEvidence`
  call (scheduler `MAX_CONCURRENT_CITATION_CALLS = 2`, `TOPIC_EVIDENCE_BATCH_SIZE = 10`).
  Total calls remain capped by `MAX_CITATION_ASSESSMENT_CALLS = 32` / 4 minutes.
  Live L1: 13/32 calls, L4: 12/32, L5: 3/32, L3: 19/32 — no run came close to the cap.

## Evidence format (FIX 2)

For each week-gap candidate only, the merged §76 record (title + best non-title, basis and
dedup unchanged) now has three **labeled, deterministic, bounded** lines appended to its
`text` (whitespace-collapsed, quote offsets stay 1:1):

```
Contents: <best-matching ToC line / section heading>   (<= 240 chars)
Description: <best-matching 400-char window>          (sliding step 200 chars)
Citation: <composeCatalogCitation(book)>              (<= 240 chars)
```

ToC/window selection uses whole-token (light-stemmed) overlap with the week topic; ties break
on the earliest record position — no model call, no free-text summary. All fields come from
the verified catalog record. Quote anchoring, `coverageRelation` rules, `sameInstructionalMeaning`
and `substantiveCoverage` checks are untouched. A fully refused week stays honestly uncited.

## Tests / gates

| Gate | Result |
|---|---|
| New focused file `ai-lp-empty-refs-fix` | **10/10 pass** |
| Week-gap discovery suite | **29/29 pass** |
| 17 focused suites (planner, evidence, judge, selection, budget, scaled cap, multibook, refusals, subtopic gate, store, scoping, repair, additional view) | **324 pass / 1 pre-existing env-only failure** (`ai-catalog-evidence-visible-drafting` missing `/tmp/opencode/catalog-assisted-evidence-visible-drafting-20261107/`; directory created → **13/13 pass**). Effective: **324/324 pass** |
| eslint on 3 changed files | **clean, exit 0** (0 new, 0 pre-existing) |
| Full backend suite | not run — no shared contract changed (task: focused suites only) |

## Live verification (6/6 runs, clones only, no applies)

Baseline `cited` = non-empty `references` cells of 13 LP rows (11 instructional + 2 CARE).
CARE rows (Week 10, Week 19) are intentionally empty in every run.

| Run | Clone / mode | Job / Proposal | Cited before → after | Week-gap (weeks / staged / judged) | Judge calls | Duration |
|---|---|---|---|---|---|---|
| **L1** | `lpfclone_l1` · full/auto, empty instruction (user's failing mode) | `0a5aab940e4a042a73bce389` / `prop_cacce5899227b8353e4eb6a8` | **9 → 11** | 1 / 5 / 5 | 13/32 | **110.1 s** |
| **L2** | `lpfclone_l2` · segment `learning_plan`, empty instruction | `1f5d1fa4df2cd60ce5851e92` / `prop_3342e42ff8d482513219cb2e` | 9 → 9 | path not applicable (no catalog-assisted/no-selection week add) | 10/32 | 70.7 s |
| **L3** | `lpfclone_l3` · full/auto, empty instruction (variance repeat of L1) | `c51c018344ee64089eef8dfe` / — | failed (`GENERATION_FAILED`, known bibliography-cap defect) | 3 / 15 / 15 | 19/32 | 113.8 s |
| **L4** | `lpfclone_l4it` · IT 101 *Introduction to Computing*, full/auto | `6d4e7e6249ad7a439c8da80c` / `prop_2ba387c1d4d0f84e31a498b0` | **8 → 11** | 3 / 15 / 14 (1 stopped by per-week cap 3) | 12/32 | 123.9 s |
| **L5** | `lpfclone_l5` · segment edit `Add a citation to Week 6-7…` | `7b2c62e7c147ca6388208700` / `prop_2037e3156a48bc8399a3f3d7` | **9 → 10** (single-cell REFINE) | 1 / 5 / 5 | 3/32 | 40.7 s |
| **L6** | `lpfclone_l6` · explicit “Add reference citations for every week…” | `7ace6546853839b527b7c232` / — | failed — R3/R4 scope defect still present | not applicable | 10/32 | 69.0 s |

### L1 per-row detail (the user's failing mode)

| Row | Week | Before | After | Status |
|---|---|---|---|---|
| 0 | Week 1 | 0 | **151** | `complete` |
| 1 | Weeks 2-3 | 365 | 489 | `complete` |
| 2 | Weeks 4-5 | 287 | 287 | `complete` |
| 3 | Weeks 6-7 | 0 | **151** | `complete` |
| 4 | Week 8 | 296 | 417 | `complete` |
| 5 | Week 9 | 365 | 496 | `complete` |
| 6 | Week 10 (CARE) | 0 | 0 | intentionally uncited |
| 7 | Weeks 11-12 | 479 | 406 | `complete` |
| 8 | Weeks 13-14 | 432 | 475 | `complete` |
| 9 | Weeks 15-16 | 406 | 491 | `complete` |
| 10 | Week 17 | 224 | **224** | `complete` — baseline citation retained byte-for-byte |
| 11 | Week 18 | 523 | 373 | `complete` |
| 12 | Week 19 (CARE) | 0 | 0 | intentionally uncited |

Judge events (L1): `week_gap_diagnostics` staged/judged = 5/5 (one week), verdicts
`1 supported / 4 unsupported`, reasons include the unchanged verbatim
“Health-sciences research text includes ‘Critical evaluation of published research…’” and
“Catalog contents list only general research stages…” refusals. `citation_plan`:
`11 complete, 0 without support, 0 uncovered`; assessment 13/32 calls, 32 s.
No `grounding_gap`, cap, or quote-unverified event. Week-gap phase 8.25 s.
Latency **110 s vs baseline R1 124 s** — no regression.

### L4 per-row detail (different course)

8 → 11 cited. Week 1, Weeks 6-7 and Weeks 11-12 were discovered (5 staged each); 14 of 15
staged candidates judged (the 15th stopped because Week 11-12 reached the 3-source cap —
cap preserved). One supporting candidate was found at rank 5 in Weeks 6-7 — **the exact
case the old K=3 shortlist could never judge**. Week 17 (150) retained; CARE rows untouched.

### L5 detail (edit path)

Single-cell `REFINE` inserted one verified catalog citation into Weeks 6-7
(`Dane, F. C. (2023). Evaluating research. SAGE. …biblionumber=29283`). Week-gap replay
staged/judged 5 (1 `supported`, 2 `unavailable`, 2 `unsupported`). Week 17 (224) and both
CARE rows unchanged; no other cell touched. `requested_addition_count_unmet` is the known
bibliography-count soft event, not an evidence refusal.

### L3 / L6 honest failures

- **L3** failed with the pre-existing `The additional-reference selection exceeds the book
  limits` (diagnosis R7) — a bibliography-selection/cap defect unrelated to empty LP cells.
  Its citation plan was `10 complete, 1 without support` and the widened replay still ran
  (3 weeks, 15 staged, 15 judged, 19/32 calls), proving the fix operates under variance.
- **L6** failed with `The request produced no reviewable changes. Nothing was saved.` despite
  `citation_plan: 9 complete, 0 without support` — the R3/R4 scope/no-diff defect. **Out of
  scope** for this change (no small deterministic fix inside this commit); it remains failing.

## Deploy state

Code commit `db69b03b9ecb071ca9aab7632e9f6f169b198a25` on
`fix/lp-empty-refs-topk-evidence`; `Agaseeyyy/main` fast-forwarded `a61494f8..db69b03b`
(clean FF, only this change). Local `main` left untouched at `8603e43d` (five unrelated
unpushed commits); no merge/force push. Backend restarted from this worktree, healthz 200;
VPS via automatic CI/CD. Verbatim refs and push output: `DEPLOY-VERIFY.md`.

## Rollback

Single-commit revert: `git revert <commit>`. The constant (`CANDIDATE_JUDGE_POOL_SIZE = 5`,
`WEEK_GAP_TOP_K` default) and the evidence addendum (new module + one call site) are both
inside that one commit; reverting restores `WEEK_GAP_TOP_K = 3` and the original §76-only
evidence payload. No config, DB, migration or user-draft change to roll back. `git revert`
on remote main triggers the same automatic CI/CD rollback.

## Caveats

- R3/R4 explicit “every week” instruction still fails (L6) — separate scope/no-diff defect.
- L2 (section mode, no catalog-assisted draft) does not enter the week-gap path, so its
  result is unchanged by this fix; its Week 17 `search_truncated` and Weeks 6-7 gap are
  pre-existing behavior (diagnosis R2 also showed Week 17 unavailable).
- Judge variance at temperature 0 is real: L1's Week 1/Weeks 6-7 fills came from different
  weeks than L4's; every installed citation is a verified catalog record, never fabricated.
- Widening to K=5 judged up to 5 candidates per empty week; 15 staged candidates in L3/L4
  stayed inside the 32-call allowance (19/32 and 12/32) with no latency regression.
