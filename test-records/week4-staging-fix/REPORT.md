# §118 — Week-4 candidate-staging fix (compound-query discovery)

**Verdict: fixed.** The §116-enriched Full-Stack book (`cmtyr3mfv01bx0g8kat1zmoo7`) now reaches the Week-4 judge pool, is `supported`, and is cited in **3/3** live runs with the verbatim quote `6.4 Building REST APIs with Express.js 5.3 Routing and Navigation Contents: 8.2 Fetch API / Axios for HTTP Requests`. One revertible code commit `f32e7b94`; docs commit follows. No judge/criteria, embedding, schema, `ai_config`, evidence-oracle or draft change. DB `syllabus_catalog_prod_clone_20261103` unchanged.

## 1. Trace — quoted evidence, then mechanism

### Reason taxonomy (file:line, post-change numbers)

| State | Written where | Meaning |
|---|---|---|
| `shortlistTruncated = true` | `topic-citation-planner.js:830` (proposed/replacement round, `ranked.length > roundShortlistLimit`), `:1732` / `:1735` (component sweep, > `CANDIDATE_SHORTLIST_SIZE=3`) | Bounded-but-healthy retrieval: judgeable candidates existed but overflowed the shortlist. |
| Terminal reason `shortlist_truncated` | `topic-citation-planner.js:1924` | Kept for that component; status `unavailable` at `:1923`. |
| Terminal reason `no_supported_evidence` | same `:1924` fallback (`sawCandidate ? ... : no_usable_candidates`) | Candidates seen and judged, none supported. |

### Why the compound query failed (read-only probes; `probe.cjs`, `vector-probe.cjs`, `rank-probe.cjs`)

Week-4 requirement `rowIndex 2`, component phrase exactly `Express.js Fundamentals; What is Express.js; Creating an Express server; Handling HTTP requests and responses; Routing basics` (confirmed in K1/K2 `week_gap_diagnostics.query`).

| Probe | Result |
|---|---|
| Exact compound query, `limitPerPool=5`, floor 0.25 | `pathRows = {title:0, vector:15, description:0, contents:0, subjects:0, chunks:9}`; target **absent** from the 20-candidate pool. |
| Exact compound query, `limitPerPool=20`, floor 0.18 | `pathRows.vector=60`, `contents=0`; target **still absent**. `status.selection:"truncated"`. |
| Raw vector rank, no depth cap, floor 0 | target rank **24** in `OPEN_ALEX`, similarity **0.4419**; absent in `CSPC_LIBRARY` / `OAPEN`. |
| Same at depth 32 / 40 | target enters the pool but ranks **21 / 25** under `rankBundles` (campus-first, score 1 vs 0.667 for broad-campus ToC lines) — still outside K=5. |
| Constituent lines at depth 20 | `What is Express.js` → target rank **2**; `Express.js Fundamentals` → rank **4**; `Creating an Express server` → rank 7; `Express.js` → rank **1** (exact ToC phrase, score 3). |
| Five constituent pools merged, score-first ranking | pool 164 / rankable 79 → target rank **1**, best evidence `6.4 Building REST APIs with Express.js`. |

**Diagnosis:** not a `minSimilarity` cutoff (0.4419 ≫ 0.18), not absent evidence, not a judge-guard failure. Two compounding retrieval facts: (1) `websearch_to_tsquery` ANDs the whole joined phrase, so `catalog-evidence.js:179-199` contents path returns 0 rows and the vector pool (depth 20) misses the book at rank 24; (2) campus-first `rankBundles` would keep it out of K=5 even if the pool were deepened. **Reason-class gating is not the decisive live cause:** K1/K2 events show `Relaxed second-pass discovery for Week 4: 5 additional candidate(s)` — in the §108 fill-empty route `shortlistTruncated` is often set *after* `gapWeeks` is selected (`:830`/`:1732` vs `:1246`), so Week 4 already reached the relaxed pass and still failed. Extending the trigger alone would have changed nothing.

### Chosen mechanism (option b, with the trigger widened defensively)

1. **Bounded compound-constituent discovery** (`topic-citation-planner.js:75`, `:145-167`, `:1457-1489`): when a relaxed-pass component phrase contains ≥2 `;`-separated authored lines, discover each line in parallel (≤5, same depth 20 / floor 0.18 / per-week timeout), merge candidates (highest similarity wins), chunks and path statuses. Non-compound weeks keep the single call byte-for-byte.
2. **Score-before-campus ranking for compound weeks only** (`:1538-1548`): priority book first, then evidence score, then campus as tie-break. `rankBundles` unchanged for every other week. This removes the broad-field adjacency crowding that hid a specific `6.4 Building REST APIs with Express.js` ToC match.
3. **Explicit staging-shortfall eligibility** (`:1253-1263`, `:1432`): weeks carrying `shortlistTruncated` now also reach the *same* relaxed pass with the *same* `grounding_gap` event; §66 `gapWeeks` (`:1246-1251`) and every terminal reason at `:1924` are untouched. This makes the class reachable on routes where the flag is set before gap selection.

No prompt, verdict class, §112 string, K=5, per-week cap, kill switch or reason label was changed. All widening is retrieval-side and reported in existing `grounding_gap` / `citation_reuse` vocabulary; `relaxedSecondPass.weeks[].compoundQueries` exposes the fan-out count.

## 2. Budget math (unchanged judge accounting)

- §66 (no unified chain): `3 weeks × ceil(5/2)=3 calls` = 9; §113 adds ≤8 × 1 = 8 → **17 ≤ 32**.
- §114 unified chain: ≤19 week-gap calls + ≤8 relaxed calls = **27 ≤ 32** (comment at `:78`, unit test asserts).
- Compound fan-out adds **zero judge calls**: all ≤5 staged candidates still go through ONE `evaluateTopicEvidence` batch per week (≤10 cases). It adds ≤5 *discovery* calls per compound week, run in parallel inside the existing 8 s per-call / 20 s total relaxed wall allowance. 4-minute hard cap and `assessmentExhausted()` unchanged.
- Live: **24/32 (66 s), 23/32 (59 s), 21/32 (60 s)** — never exhausted (W2 terminal notes `total_budget_exhausted` only after its third relaxed week staged 0).

## 3. Tests

`13/13` relaxed-pass suite (`ai-adaptive-relaxed-second-pass.test.js`, 7 prior + 6 new), `166/166` across relaxed-pass + week-gap(29) + topic-evidence(26) + refusals + over-match(§103) + no-reviewable(§104) + unified-chain(§114, 9) + scaled-cap + catalog-scoping. **Zero new failures; no full suite** (no `shared/` change). §112 byte-pin test still green. `npx eslint` clean on both changed files.

**Legitimately affected expectations (all three listed):**
1. `zero staged candidates -> …` — relaxed discovery count `1 → 3` and a new distinct-query assertion; the fixture's Week-8 topic is compound, so one pass now issues three constituent calls. `weeksAttempted`, event text, staged/judged counts unchanged.
2. `candidates exist but are metadata-only …` — same count `1 → 3`; honest-empty assertions unchanged.
3. Test harness stub classification — `isRelaxed && seen > 1 ? relaxedBooks : firstPassBooks` → `isRelaxed ? relaxedBooks : firstPassBooks`, because each constituent query is now seen once. No production behavior encoded.

New tests: staging-shortfall class reaches relaxed with its reason intact; compound score-first stages the specific non-campus book ahead of five broad campus books; non-compound weeks keep one discovery call and no compound diagnostics; kill switch disables the staging-shortfall path; fan-out bounded to five; one 5-case judge batch and 19+8≤32 worst case.

## 4. Live receipts (all verbatim; source `cmwv2rcwh0002ucsek6y6vzdl`, fresh clones, READ-ONLY, no applies)

Payload mirrors §116 K1/K2 / §108 U1b: `mode=segment`, `auto=false`, `includeKeys=["course_outcomes","learning_plan"]` (W3: `learning_plan` only), instruction verbatim **"Fill every empty cell in Course Outcomes and Learning Plan without changing existing content."** (W3: "…in Learning Plan…"), `withBookLookup=true`, `exclusiveBooks=false`. Source SHA-256 `db114daa…b6f93` identical before/after every clone (`*-clone.json`).

| Run | Clone / jobId / proposal | Plan line | Calls |
|---|---|---|---|
| W1 | `w4s_w1_web3_20261125` / `ab828f8516f7c5c16f6372a1` / `prop_d22102667bc5baa0be95d6ef` | `9 complete, 0 partial, 0 without support, 1 uncovered` | **24/32, 66 s** |
| W2 | `w4s_w2_web3_20261125` / `d58a2488a5078405b8145fe4` / `prop_b1cd96c6aa741a02503bdff1` | `8 complete, 0 partial, 0 without support, 2 uncovered` | **23/32, 59 s** |
| W3 (LP-only discriminator) | `w4s_w3_lponly_20261125` / `6d82af8b68e0c04d85b30c4c` / `prop_6d8350c9435e45000ce0fda9` | `9 complete, 0 partial, 0 without support, 1 uncovered` | **21/32, 60 s** |

### Week 4 — identical in W1/W2/W3

- Before `""`; after (verbatim): `Indo-continental Academic Publishers. 2025. Full-Stack Web Development: A Comprehensive Guide by Mrs. Swathi Kotturu, Dr. V. Veerabhadram, Mrs. Kiranmai Vanaparthi, Dr. A. Manikandan. Zenodo (CERN European Organization for Nuclear Research). https://doi.org/10.5281/zenodo.17797670.`
- Judge binding (verbatim): `basis:"catalog_contents"`, `locator:"tableOfContents[1]+tableOfContents[2]"`, `method:"semantic_judgment"`, quote **`"6.4 Building REST APIs with Express.js 5.3 Routing and Navigation Contents: 8.2 Fetch API / Axios for HTTP Requests"`**; `advisoryVerdict:"supported"`, `rowStatus:"complete"`, `uncoveredSubtopics:[]`.
- Relaxed diagnostics (verbatim shape): `{"weekRef":"Week 4","staged":5,"judged":5,"compoundQueries":5,"verdicts":[… 4× unsupported …, {"title":"Full-Stack Web Development: A Comprehensive Guide by Mrs. Swathi Kotturu, Dr. V. Veerabhadram, Mrs. Kiranmai Vanaparthi, Dr. A. Manikandan","verdict":"supported"}]}`.
- Transparent events (verbatim, W1; W2/W3 differ only in the last relaxed week and elapsed ms):

```
grounding_gap | Relaxed second-pass discovery for Week 2 – 3: 5 additional candidate(s).
grounding_gap | Relaxed second-pass discovery for Week 4: 5 additional candidate(s).
grounding_gap | Relaxed second-pass discovery for Week 7 – 8: 0 additional candidate(s).
citation_reuse | Adaptive relaxed second pass (§113): 3 still-empty week(s) given one deeper/lower-floor discovery, 10 additional judgeable candidate(s) replayed through the same reviewer in 20010ms. No judge criterion, cap or verdict class changed.
```

W2's third relaxed week was `Week 5 – 6: 0 additional candidate(s)` and the terminal event ended `; stopped: total_budget_exhausted`. W3's third was Week 7–8, `20014ms`. Per-week receipts: `receipts.json`, `W{1,2,3}-summary.json`, `-job.json`, `-proposal.json`, `-events.json`, `-poll.log`.

### Retention / honesty

- Weeks 2–3 keep verifying in all three runs on `6.2 Understanding NPM & Packages` (catalog_contents, `tableOfContents[0]`).
- Weeks 7–8 stay honestly empty (`status:"unavailable"`, `shortlist_truncated`) in W1/W3; in W2 the relaxed pass staged 0 for Week 5–6 and Week 5–6 also stayed empty — known judge variance (§116 K1 saw the same dip, K2 recovered). No EJS/partials evidence exists in the catalog.
- Weeks 9/19 CARE untouched; all caps ≤3; no applies; no user-draft writes.
- **Non-determinism:** the target was accepted **3/3** with the identical quote and DOI; competing books rotated, but Week 4 did not. Honest caveat: three runs on one course shape (W3 is a section-shape discriminator, not a different course).

## 5. Deploy / convergence / restart

- `git fetch Agaseeyyy` clean; FF push `6b61e6e2..f32e7b94` to `Agaseeyyy/main` (**no force**). Parent `main` regular-merge commit `52f367ac`; docs commit merged after it (see final hashes in HANDOFF).
- Production `:5000`: killed PID **158815**; restarted from `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend` as PID **269182**; `/proc/269182/fd/{1,2}` → `/tmp/opencode/backend-main.log`; **one** `GET /api/v1/book-lookup/healthz` → **200** `{"ok":true,"status":"healthy"}`.
- `CITATION_ASSUME_CONTEXT` stays off; evidence-oracle worktree untouched; no DB writes by this section (enrichment from §116 retained as-is).

## 6. Rollback

`git revert f32e7b94` removes the compound fan-out, score-first ordering and staging-shortfall eligibility, its tests and diagnostics. Runtime kill switches unchanged: `REFERENCE_RELAXED_SECOND_PASS` (and `CITATION_UNIFIED_CHAIN`) still disable their passes. Docs commits may stay. No DB restore needed.

## 7. Caveats

- The fix addresses compound-query discovery/ranking only; it does not change the §112 concept-tier judge, which is what actually grants support.
- Other READ-ONLY user drafts named in the brief (`cmwv00xh…`, `cmwuwfhjm…`, `cmwryejfv…`) are no longer present in this DB, so W3 used a fresh clone of the available source with a narrower section scope instead of an IT-101 control.
- Fan-out is bounded by five lines and the existing relaxed wall budget; a week with more authored units keeps only the first five discovery queries (transparent via `compoundQueries`).
- LLM nondeterminism still rotates non-target weeks' source mix; only Week 4's stability is claimed.
