# §76 — evidence-slot selection fix (subtask report, 2026-11-22)

Repo `syllabus-system-book-selection`; base `110cabfe`; code/tests commit `71775daa`.
DB `syllabus_catalog_prod_clone_20261103` (offline reproduction read-only; live runs write only
proposal records on the disposable test fixture).

## 1. Diff summary

| File | Change |
|---|---|
| `backend/src/modules/ai/references/topic-citation-planner.js` | Replaced the basis-name second-slot preference in `selectExcerptRecords()` with a deterministic authored-subtopic tier: verbatim authored unit (2), verbatim content-token phrase in narrative prose before any `--` chapter separator (1), else 0. Highest tier wins; equal tiers (both/neither qualify) keep `catalog_contents` → `catalog_description`, then `BASIS_RANK`, then bundle order. Caps/order/fingerprints/limit 1 unchanged. No other behavior touched. |
| `backend/tests/ai-week-subtopic-title-gate.test.js` | Updated the "ToC wins" test to the new rule (ToC explicitly names a subtopic); added: description-with-subtopic wins over a non-naming ToC, verbatim-phrase tier, both/neither tie-break, and a real-planner test proving the 520 summary reaches the judge. |
| `test-records/evidence-slot-fix/` | Offline real-book driver + result, focused/full TAP and failure-name diffs, eslint changed-file and HEAD-baseline logs, live job/proposal/screenshot artifacts, handoff §76, this report, deploy verification. |

No change to judge prompt/schema/admission/verdict rules, `related_only`, `termGate`, quote anchoring,
`SELECTED_BOOK_EXCERPT_LIMIT`, quotas, discovery, UI, `ai_config`, DB, or history.

## 2. Selection rule

For a compound week with an admitted `catalog_title`:

```
tier(record) = 2 if any authored subtopic phrase appears verbatim in record.text
               1 if (no 2) a verbatim adjacent content-token pair of one authored
                  subtopic appears in record.text before the first " -- " separator
                  and that prose prefix contains a sentence terminator
               0 otherwise
pick max tier; tie -> catalog_contents, catalog_description, BASIS_RANK, bundle order
```

Rationale for tier 1: the real `catalog_description` window is the MARC 520 summary **plus an
appended table of contents**; the `catalog_contents` record is a pure dash-separated chapter list.
Matching only the prose prefix is what lets the summary's "needs assessment" statement count as an
explicit subtopic name without letting a chapter list do so. Only existing helpers/constants are
used (`normalizeText`, `contentTokens`, `containsPhrase`, `BASIS_RANK`); no new parser or model call.

## 3. Offline proof (real book, production single-case judge)

Driver: `test-records/evidence-slot-fix/offline-real-book.cjs`. Result:
`test-records/evidence-slot-fix/offline-real-book.json`.

- Real evidence array built from the DB with the production helpers; selector selected
  `t_cmu1poagp0c6lf18kcsys135p` (title) + `d_cmu1poagp0c6lf18kcsys135p_0`
  (`catalog_description`, chars 0–1599). The selected second record contains the 520 summary
  verbatim; the `catalog_contents` record no longer does.
- Real `generateOnce` + `evaluateTopicEvidence`, one case per call, `termGate:false`, `scope:"week"`,
  production `bookContext` (title + full description):

| Stage | supported / 3 | relation | anchored quote |
|---|---|---|---|
| selected 520 summary | **3/3** | `partial_component` (both booleans true) | `Case Studies in Needs Assessment offers insights about the practice of needs assessment in dynamic, real-world organizations and communities.` (all 3 runs) |
| selected title | 2/3 | `partial_component` | varied across runs (known provider variance) |
| control: unrelated title | 0/3 | `none` | – |
| control: Evaluating research | 0/3 | `related_only` | – |
| control: genuine partial | 3/3 | `partial_component` | anchored |

The path is not stuck-open or stuck-closed; the decisive fix is that the passing summary now
reaches the judge. Sessions are non-deterministic at temperature 0 (an earlier parent session with a
`bookContext` that omitted the description scored the summary 0/3), so control outcomes matter.

## 4. Tests / gates

- Focused 9 suites: `focused.tap` → **240/240 pass**; `focused-failures.txt` empty → zero new vs baseline.
- Full backend: `backend-full.tap` → 1795 tests, 1750 pass, 38 fail, 7 skipped.
  `backend-full-failures.txt` vs `test-records/retest-r12/final2-failures.txt`:
  `comm -23` empty (zero new), `comm -13` empty (zero missing).
- `backend-eslint-changed-files.log`: 1 pre-existing `no-unsafe-finally` in the planner;
  `head-lint/eslint.log` from `HEAD:` copies shows the same single error → zero new lint errors.

## 5. Live verification (fixture only; 3/3 runs used)

Driver `test-records/evidence-slot-fix/live-run.mjs`; fixture `title_gate_fix_ita315_week67`;
exact prompt `add reference citation for week 6-7 in the learning plan`; no apply.

| Run | Job ID | Proposal ID | Verdict |
|---|---|---|---|
| L1 (single book) | `baa069d2db08db22278382bd` | `prop_c85a92097d724aa8ab6d24d6` | `done`, 1 verified citation, no `unsupported_selection`; soft `requested_addition_count_unmet` |
| L2 (single book, repeat) | `b1d49e877dd38a84c15ab41d` | `prop_2d4bf289ce04e1baa0708fcb` | identical — stable |
| L3 (both books) | `69ef62e8ca34916658166e3b` | `prop_eddac3600d5777451e430ac2` | supported `[Case studies]`, refused `[Evaluating research]`; `unsupported_selection` carried as question; 0 ops, row unchanged |

Week 6–7 `references` cell, verbatim (L1 = L2):

```
before: ""
after:  "Russ-Eft, Darlene F, Sleezer, Catherine M. 2020. <em>Case studies in needs assessment</em>. SAGE. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11734."
```

No proposal was applied; the fixture row in the DB remains empty. Screenshots: `live/L1-week67-card.png`
(Learning Plan section) and `live/L1-ui-sam.png`; the row dropdown did not advance to the Week 6–7
card in this session, so the row diff is taken from the job suggestion JSON, not the screenshot.

## 6. Remaining gap and caveats

- **Evaluating research is still refused** under the production single-case judge (0/3) and live.
  This is a catalog/evidence gap, not a selection gap. It needs records with real chapter text for
  subtopics 2–4; an unevidenced override would not be a verified citation.
- L3 shows partial success honestly: the supported book is recognized but a refused co-selection
  leaves 0 operations and an empty row (bibliography `total_limit_exceeded`).
- The judge is a live model; the anchored 520 summary result is 3/3 in this session, but an earlier
  session differed. Do not claim deterministic judge output.
- Fixture only; user drafts untouched. No `ai_config`, DB, migration, or history changes.

## 7. Artifacts

`test-records/evidence-slot-fix/` (committed): `offline-real-book.cjs`, `offline-real-book.json`,
`focused.tap`, `focused-failures.txt`, `backend-full.tap`, `backend-full-failures.txt`,
`backend-eslint-changed-files.log`, `head-lint/eslint.log`, `live/` (job/proposal/screenshots),
`backend.log`, `REPORT.md`, `DEPLOY-VERIFY.md`. Cookie jars and API keys stay in `/tmp` and are
never committed.
