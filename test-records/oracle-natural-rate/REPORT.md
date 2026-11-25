# §131 — Evidence oracle natural-rate measurement (unshaped drafts, Playwright-driven UI)

**Question:** on real, unshaped drafts, does the §117 evidence oracle contribute accepted citations?

**Answer: no — 0 contributions across 3 drafts / 30 mapped weeks.** The only proven acceptance remains the
deliberately shaped database week from §130. Recommendation: keep `EVIDENCE_ORACLE_ENABLED` off by default.

## Method

- Local backend `:5000` (parent checkout), restarted with `EVIDENCE_ORACLE_ENABLED=true` inline in
  `backend/.env` for the duration of the test only.
- Playwright (Brave) drove the real UI: dev login as QA Instructor, opened each draft at
  `?mode=edit&section=sec-loop-v-learning-plan`, opened the SAM panel, and clicked the §108
  **"Fill empty cells"** card (the same payload a real instructor produces:
  *"Fill every empty cell in Course Outcomes and Learning Plan without changing existing content."*).
- Proposals were read from `syllabus_ai_update` and inspected for oracle-attributed evidence
  (`External evidence` / oracle locators) and oracle diagnostics.

## Runs

| # | Draft | Proposal | LP weeks mapped | Cited weeks | Oracle evidence entries | Oracle diagnostics |
|---|---|---|---|---|---|---|
| 1 | `oracle_google_rung_e2e_web3` | `prop_0c19bdd4c150397e5081cbae` | 10 | 9 (Weeks 2–8, 10–18) | **0** | none (`meta` keys: searchStats, assumeContext, citationRequest, contextReadKeys, freshGeneration, referenceReview, referenceMapping, week1Orientation, weekGapDiscovery) |
| 2 | `oracle_fallback_e2e_web3` | `prop_6249c0da205d5e5e3baa23be` | 10 | 9–10 | **0** | none |
| 3 | `oracle_smoke_web3_20261125` | `prop_60765c02ec5d81e7e6d4f706` | 10 | 9 (Week 1 refused; Weeks 9/19 CARE) | **0** | none |

No `Evidence oracle …` event appeared in the backend log for any run.

## Why the oracle never engaged

The oracle is a **last-resort phase**: it runs only for weeks that remain uncovered after the
normal rounds (§113 relaxed + §118 fan-out) **and** whose staged candidates are *thin* records.
On these drafts:

- Non-CARE weeks were covered by the ordinary catalog pool (web-dev topics are well represented:
  Full-Stack, Pro React, PHP 8, MySQL workshop, Database systems …).
- Week 1 (course orientation / VMGO) remained uncovered, but its candidates were judged and
  refused by the week-gap layer — and they are not thin records (so the oracle's admission
  condition was never met).
- The thin Zenodo book (*Databases and SQL: From 0 to 100*) was not staged for these weeks'
  compound queries.

So the natural case for this course family is structurally hostile to the oracle: it has nothing
to add where the catalog is already rich, and its only gap week (EJS, Weeks 7–8) has **no held
book with external evidence either** (no catalog book mentions EJS; no external source can
substitute).

## Verdict

| Measure | Result |
|---|---|
| Natural oracle contribution rate | **0 / 3 drafts, 0 / 30 mapped weeks, 0 accepted citations** |
| Proveable capability | yes — §130: a shaped SQL week cited from a Zenodo OA PDF, judge quote verbatim, cache-first rerun |
| Practical value today | narrow: only courses whose uncovered weeks have thin OA-deposit candidates |

**Recommendation:** keep `EVIDENCE_ORACLE_ENABLED` absent (off) in production. It remains a proven,
tested, dormant capability; enable it selectively if a course with genuine catalog gaps (and OA
holdings) appears, or after the catalog grows open-access content.

## Cleanup / state

- `EVIDENCE_ORACLE_ENABLED` removed from local `backend/.env`; `:5000` restarted (PID 573477), healthz 200.
- `EVIDENCE_ORACLE_ENABLED` was never present in production.
- Oracle-tagged cache rows: **0**.
- The three proposals remain `PROPOSED` on disposable clone drafts; nothing applied, no user drafts touched.
- `CITATION_ASSUME_CONTEXT=true` (owner-enabled earlier) left untouched.
