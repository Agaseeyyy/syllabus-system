# §113 — Adaptive relaxed second-pass candidate discovery (2026-11-25)

Code+tests: one revertible commit **`c86c5126`** on `fix/concept-match-judge-tier` (merge integration `e4a31f62`), based on converged `01046d5e` + parent `c9792185`. Docs commit follows. No migration, `ai_config` write, schema change or user-draft write. DB `syllabus_catalog_prod_clone_20261103`. Artifacts/harness: this folder. Source draft `cmwv00xh00000u9se5fmyzjy4` READ-ONLY (SHA-256 hash before/after each clone insert, identical, e.g. `e32221da…cf8422add554314f7278de5cf0`); every live job used a disposable clone. No applies.

## 1. Phase 1 — actual admission gates, quoted (pre-change lines)

| Gate | file:line | Constant / value | Effect |
|---|---|---|---|
| Book-tab query-level relevance gate | `book-lookup/utils/constants.js:33`, `book-lookup.service.js:170` | `SEARCH_QUERY_MIN_TOP_SIMILARITY = 0.47` | Only in the UI hybrid search; **not** in citation discovery |
| Book-tab per-result floor | `constants.js:34`, `book-lookup.service.js:137` | `SEARCH_RESULT_MIN_SIMILARITY = 0.35` | Explicit override for `lookupBook`; **not** inherited by the planner |
| Planner vector floor (binding retrieval floor) | `embedding.repository.js:57-65`, SQL at `:85` | default `0.25`, override `BOOK_MIN_SIMILARITY` | `discoverCandidates` calls the injected vector path **without** `minSimilarity` (`catalog-evidence.js:135-137`) |
| Chunk similarity floor | `catalog-evidence.js:37`, `rag.js:247` | `chunkMinSimilarity = 0.3` | Chunk path only |
| Per-pool candidate cap (**the real binder**) | `catalog-evidence.js:67,263-266` | `limitPerPool` default 10; planner uses `5` (`planner §66`) / `3` (component phase) | `if (pool.length > limitPerPool) status.selection = "truncated"` — extra judgeable rows never enter |
| Display shortlist | `planner:48` | `CANDIDATE_SHORTLIST_SIZE = 3` | §102 judge pool widening below is separate |
| Judge pool K | `planner:55` | `CANDIDATE_JUDGE_POOL_SIZE = 5` | §102, unchanged by this fix |
| Metadata/no-evidence exclusion | `planner:525-533` `admissibleEvidence`, `:700-703`, `:1230-1234` | `title_not_explicit` / `topic_term_absent`; `if (!evidence.length …) return null` | No evidence text → never staged (stands in the relaxed pass too) |
| Round eligibility | `planner:733-739` `eligibleForRound`, `:689` `assessedForStage`, `:805` `assessedEvidence` | `no_supported_evidence` weeks only; already-judged deduped | Provider/budget/CARE/shortlist/policy gaps never reopened |
| Empty mapping produced | `planner:1728` | `sawCandidate ? "no_supported_evidence" : "no_usable_candidates"` | `sources:[]`, `evidence:[]`, `status:"unsupported"` |
| Assessment budget | `citation-assessment-run.js:5-8`, `evaluate-topic-evidence.js:5` | 32 calls, 4 min, 2 concurrent, 10 cases/call | Shared by every round; hard cap + `assessmentExhausted()` |

Baseline `prop_2f89727faee6b594e5dc5421` (2026-11-24T18:00:37Z): 7/9 non-CARE LP weeks cited; Weeks **1, 6-7, 9, 18** = `status:"unsupported", sources:[], evidence:[], reason:"no_supported_evidence"`. §66 had already staged/judged 5 candidates for Week 1 and 2 other weeks (`WEEK_GAP_MAX_WEEKS=3`); all four empty weeks are honest "judged but none supported".

## 2. Probe numbers (read-only, `probe.cjs` / `probe-deep.cjs`, `probe*.json`)

| Empty week | `limitPerPool=5`, floor 0.25 | floors 0.18 / 0.12 / 0.10 / 0.08 | `limitPerPool=20`, floor 0.25/0.10 | NEW judgeable beyond the 5-per-pool cap |
|---|---:|---:|---:|---:|
| Week 1 | 20 cands / 6 judgeable | 20 / 6 (identical) | 64 / 20 | **14** |
| Weeks 6-7 | 21 / 8 | 21 / 8 | 66 / 31 | **23** |
| Week 9 | 19 / 15 | 19 / 15 | 64 / 48 | **33** |
| Week 18 | 21 / 15 | 21 / 15 | 65 / 38 | **23** |

Vector rows are **15 at every floor** (3 source tags × 5 per tag) — all ≥0.25. Lowering the embedding floor alone surfaces **zero** new candidates. Cause classification: **(a) not score-cutoff**, **(b) not metadata-only-only**, **(c) not absence**: the binding cause is the **5-per-pool retrieval cap + K=5 ranking**, hiding real judgeable books, e.g. *Fundamentals of software architecture* (0.5079, ev2), *Database systems* (0.4969, ev2), *Learn enough HTML, CSS and layout to be dangerous* (0.4513, ev2), *Systems analysis & design* (0.4844, ev2), *Deploying Enterprise Systems* (0.4760, ev1).

**Chosen relaxed floor(s)** (`planner:66-70`): `RELAXED_SECOND_PASS_POOL_DEPTH = 20` (decisive: 5→20) and `RELAXED_SECOND_PASS_MIN_SIMILARITY = 0.18` (secondary guard; probed 0.10/0.05 with no additional effect on these topics). Named, exported, kill-switchable via `REFERENCE_RELAXED_SECOND_PASS` / `RELAXED_SECOND_PASS_MAX_WEEKS` (8) / `RELAXED_SECOND_PASS_TOTAL_BUDGET_MS` (20000). The §66 total budget still governs entry; §66 flags/caps and kill switch remain byte-identical.

## 3. Diff (one commit, 3 files, +465/−9)

- `topic-citation-planner.js`: 4 named constants; `reviewRetainedRound` gains `batchWave` (used **only** by the relaxed round; §66 waves of 2 untouched); one relaxed pass after §66 for `stillEmpty` gap weeks — deeper retrieval + lower vector floor, **same** identity/policy filters, `buildEvidenceForBook`, `admissibleEvidence`, §76 excerpt selector, `decide()`/§112 judge, §102 K=5, caps and per-week stage isolation. Metadata-only rows still cannot be staged. Emits `grounding_gap`: `Relaxed second-pass discovery for <week>: N additional candidate(s).` (also when N=0), plus a terminal `citation_reuse` summary and a `relaxedSecondPass` diagnostics key (only when the pass ran).
- `reference-postprocess.js`: lifts the new diagnostics into proposal group metadata (stripped from saved content by `stripRowReferenceMetadata`); no-gap/kill-switch output unchanged.
- `ai-adaptive-relaxed-second-pass.test.js`: 7 focused tests (support+refusal, metadata-only honest empty, no-trigger when covered, kill switch, cap 0, batched-call accounting, §112 byte-identical criteria).

**Untouched and asserted byte-identical:** the two §112 criteria strings in `evaluate-topic-evidence.js:174/177` (full quote asserted in the new test), verdict classes, `refuse()`/`anchorSpan`, quote anchoring (§76), §102 K=5 / per-week cap 3, exclusivity, Week-17 retention, CARE handling.

## 4. Worst-case budget math

Each relaxed week stages ≤5 cases and schedules them in one wave → one `evaluateTopicEvidence` call (≤10 cases). §66 keeps waves of 2 → `ceil(5/2)=3` calls/week × 3 default weeks = 9. Relaxed adds ≤8 weeks × 1 = 8. **9 + 8 = 17 ≤ 32**; the shared 32-call/4-minute allowance and `assessmentExhausted()` guards remain the hard cap (no new budget). Direct live run used **21/32** calls, 50.3 s, not exhausted. Unit test asserts a 5-case batch and the arithmetic.

## 5. Tests / gates

Focused suites (each file run separately): new **7**, week-gap **29**, topic-evidence **26**, no-reviewable **14**, refusals **48**, multibook controller **6**, multibook partial **5**, over-match **13**, scaled-cap **9**, topic-contract **82**, subtopic-title **16**, lp-empty **10**, assessment-budget **14** = **279 tests, 0 failures**. `npx eslint` on all 3 changed files: clean. No full suite (no `shared/` change). No pre-existing expectation modified or removed; golden kill-switch fixture still passes byte-for-byte.

## 6. Live verification

**Generation jobs (≤4 runs; all `done`, no applies).** Source draft read-only; payload reconstructed from the baseline proposal's 13-week LP rows. **None of the four entered the catalog-assisted fallback path**: the request-strategy classifier routed three to `mode:"segment"` and one (`L1c`) to full but non-catalog-assisted (`citation_reuse` = "Tried 14 retained…", no `citation_proposals` event). Therefore **no relaxed event was emitted in those jobs** — a routing limitation, not a code failure. Verbatim per-week citation lengths (`week:cites`):

| Run | Clone / job / proposal | ms | Per-week cites (order: W1, W2-3, W4-5, W6-7, W8, W9, CARE10, W11-12, W13-14, W15-16, W17, W18, CARE19) |
|---|---|---:|---|
| baseline | source / `prop_2f89727faee6b594e5dc5421` | — | 0, 1, 1, **0**, 1, **0**, 0, 1, 1, 1, 1, **0**, 0 |
| L1 | `ar_l1_web3_relaxed` / `0ea72919e269093fffdc77bc` / `prop_c5968a1a2a11b78a3cc51f89` | 51,368 | 0, 1, 1, **1**, 1, **1**, 0, 1, 1, 1, 1, **1**, 0 |
| L1b | `ar_l1b_web3_relaxed` / `b9c9a0180c33192fed711fa0` / `prop_23bcce70c20cdbe877be1d91` | 62,281 | 0, 1, 1, **1**, 1, **0**, 0, 1, 1, 1, 1, **1**, 0 |
| L1c | `ar_l1c_web3_relaxed` / `4f950437cc060e52f6028ef7` / `prop_b3194a1cb3c3a4601b625d2f` | 116,979 | 0, 1, 1, **1**, 1, **1**, 0, 1, 1, 2, 1, **1**, 0 |
| L4 | `ar_l4_web3_relaxed` / `6fee9aaca68d611f3c995465` / `prop_3f8c1d436d855942b1a3f381` | 45,995 | 0, 1, 2, **1**, 1, **1**, 0, 1, 1, 1, 1, **1**, 0 |

CARE rows stayed empty in every run; no fallback events; no fallback where the first pass found candidates (unit-tested separately).

**D1 — direct LIVE planner verification** (`direct-live.cjs`, real Prisma catalog + real Mistral judge, `catalogAssisted:true`, week scope, no draft/proposal write; not a generation job): **4 relaxed passes**, 15.0 s discovery + 15.6 s relaxed, **21/32** assessment calls, 50.3 s total. Verbatim events:

```
grounding_gap | Relaxed second-pass discovery for Week 1: 5 additional candidate(s).
grounding_gap | Relaxed second-pass discovery for Weeks 4-5: 5 additional candidate(s).
grounding_gap | Relaxed second-pass discovery for Weeks 6-7: 5 additional candidate(s).
grounding_gap | Relaxed second-pass discovery for Weeks 15-16: 5 additional candidate(s).
citation_reuse | Adaptive relaxed second pass (§113): 4 still-empty week(s) given one deeper/lower-floor discovery, 20 additional judgeable candidate(s) replayed through the same reviewer in 15648ms. No judge criterion, cap or verdict class changed.
```

Judge verdicts (verbatim titles from `D1-direct.json`): Week 1 — 5× `unsupported` (*Evaluation of CSPC web-based travel and tours system…*, *React application architecture for production*, *Internet Technology and Web Design…*, *Software for computer networks and web servers*, *A tale of three learning management systems*). Weeks 4-5 — 5× `unsupported` (*Pro react 16*, *Computer fundamentals*, *Web engineering.*, *Computer systems and networking technology*, *Internet and web designing*). Weeks 6-7 — 5× `unsupported` (*Learn enough HTML, CSS and layout to be dangerous*, *PHP & MySQL*, *PHP 8 solutions*, *Designing and prototyping interfaces with Figma*, *The web accessibility project*) — the concept tier honestly refuses these for the templating/data-binding week. Weeks 15-16 — 1× `unsupported` (*The ultimate kali Linux book*) + 4× `supported` (*Web-based management system for CSPC's production and auxiliary services…*, *Web-based student-faculty portal for Masoli high school*, *Metasys 4.0*, *Simplisafe*), capped to 3 citations/week. Verdicts were respected in both directions; no metadata-only book was staged.

## 7. Deploy / convergence / rollback

- `git fetch Agaseeyyy`; feature pushed clean FF `01046d5e..e4a31f62`, `Agaseeyyy/main` clean FF `c9792185..e4a31f62` (**no force**); local parent `main` FF-merged to `e4a31f62`; `git ls-remote` confirms both refs equal.
- Backend :5000 restarted from `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend` as PID **115140**, stdout **and** stderr → `/tmp/opencode/backend-main.log` (verified `/proc/115140/fd/{1,2}`); one `/api/v1/book-lookup/healthz` → **200**. Candidate :5001 stopped. CI/CD deploys main.
- **Rollback:** `git revert c86c5126` removes the relaxed pass, its tests and the diagnostics lift. Docs commits may stay. Kill switch alternative: `REFERENCE_RELAXED_SECOND_PASS=false` + restart (no code change).

## 8. Caveats

- The four generation runs did not exercise the fallback because model request classification chose segment/non-assisted routing; the fallback is reachable only from the catalog-assisted path (by design — the non-assisted path already has the §78 component sweep). D1 proves the changed path end-to-end with the real catalog and judge.
- Week 1 orientation/VMGO stays honestly empty in D1 (all five relaxed candidates refused: no specific constituent concept taught). Weeks 6-7 stayed empty under the final concept-tier criteria despite deeper retrieval. Weeks 9/18 citations in L1/L1b/L1c/L4 came from the legacy sweep, not this fallback.
- Model verdicts are nondeterministic; a specific title is never guaranteed. Retrieval depth 20 is bounded per week and one pass per week only — weeks that still find nothing keep the exact §112 terminal reason and now carry a visible transparency event.
