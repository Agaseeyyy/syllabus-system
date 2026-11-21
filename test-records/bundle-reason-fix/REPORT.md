# §75 — admitted-title evidence bundle + over-long reason repair (subtask report, 2026-11-21)

Repo `syllabus-system-book-selection`. Base `36983689ec61504cc682ed9bd5bc76a5b49cc18c`.
Code/tests commit `925cef623c719880ba4ee26f5913090c346f481b`.
DB `syllabus_catalog_prod_clone_20261103` (every connection guarded by `SELECT current_database()`).

## 1. Diff summary

| File | Change |
|---|---|
| `backend/src/modules/ai/references/topic-citation-planner.js` | Extracted the §74 `excerptRecords` closure into a pure exported `selectExcerptRecords(bundle, limit, item, weekScope)`. For a compound week with an admitted `catalog_title` it now returns the title FIRST plus the best admissible non-title record (ToC when present, else description) up to the SAME cap (`SELECTED_BOOK_EXCERPT_LIMIT = 2`). Limit 1 stays title-only. `bundle.evidence` order, record identity, dedup and fingerprints are untouched; the title's own-span gate in `decide()` is unchanged. |
| `backend/src/modules/ai/references/evaluate-topic-evidence.js` | New `MAX_REASON_LENGTH = 350` and pure `truncateReason()` (word-boundary, hard cut fallback). Immediately before strict `decisionSchema.safeParse`, an over-long string `reason` is replaced with its ≤350 prefix; verdict, both booleans and `coverageRelation` are copied through verbatim. A distinct `[ai/references] repaired_reason {...}` warning records the repair (lengths/codes only, no reason text). `invalid_decision` is reserved for genuinely malformed/absent decisions; transport exceptions still propagate. |
| `backend/tests/ai-week-subtopic-title-gate.test.js` | +5 tests (pure selector: title+ToC, title+description, limit 1, order/dedup/scope stability; real-planner refusing stub: two bases reach the judge and the refusal stays unsupported). |
| `backend/tests/ai-topic-evidence-evaluation.test.js` | +2 new tests (361-char `related_only` refusal truncated and kept `unsupported/related_only`; genuinely malformed stays `unavailable` and transport errors still reject); 3 existing tests updated for the new boundary semantics, with an added direct schema assertion that the 350 cap itself is unchanged. |

No change to admission tightness, `related_only` acceptance, verdict rules, judge prompt/schema semantics,
the 350 cap, UI copy, discovery, scoring, quotas, `ai_config`, migrations, or history.

## 2. Before / after judge bases (real draft, READ-ONLY)

Driver `offline-replay.cjs`; real Week 6–7 row of `cmwpebpk50002llsenicbemes`, real book
`cmu1m3l4n05akf18klfmhrm7n`, exact instruction `add reference citation for week 6-7 in the learning plan`.
The stub returns the OBSERVED provider verdict (`unsupported` / `related_only`, 361-char reason) so both
records reach the judge. No draft write: `updatedAt` stayed `2026-11-21 05:35:45.967`.

| | before (`offline-before.txt`, HEAD code) | after (`offline-after.txt`, fixed code) |
|---|---|---|
| judge cases | 1 | 2 |
| judge bases | `["catalog_title"]` | `["catalog_title","catalog_contents"]` |
| evidence spans | title only | title (68 chars) + full ToC entry |
| reason handling | 2 × `invalid_decision` (`too_big`, max 350) → mapping `unavailable`, gap `provider_unavailable` | 2 × `repaired_reason` (361→349) → mapping `unsupported`, gap `no_supported_evidence` |
| evaluator result | `unavailable` / `invalid_decision` | `unsupported` / `related_only`, booleans false, explanation a verbatim 349-char prefix |
| sources | `[]` | `[]` (expected — no fake support) |

## 3. Verbatim reason-handling proof

`reason-handling-proof.json` (real evaluator, same 361-char decision):

```
originalReasonLength: 361
verdict: "unsupported"
reason: "related_only"
coverageRelation: "related_only"
sameInstructionalMeaning: false
substantiveCoverage: false
explanation: "The excerpt teaches adjacent research evaluation and sampling but omits the required
  critical appraisal of scholarly works and the stakeholder needs assessment instrumentation in
  computing. The excerpt teaches adjacent research evaluation and sampling but omits the required
  critical appraisal of scholarly works and the stakeholder needs assessment"   (349 chars)
repairedReasonIsPrefix: true
isUnavailable: false
```

Backend log (after) — repair is its own diagnostic, not an outage:
```
[ai/references] repaired_reason {"batchId":"d2314150-…","caseId":0,"originalLength":361,
  "repairedLength":349,"verdict":"unsupported","coverageRelation":"related_only"}
```
Backend log (before) — the defect this removes:
```
[ai/references] invalid_decision {"issues":[{"code":"too_big","path":["reason"],"maximum":350}],
  "received":{"reason":{"length":361,"preview":"The excerpt teaches adjacent research…"}}}
[ai/references] 1 malformed decision(s) left unavailable; …; diagnostics=1
```

## 4. Tests / gates (verbatim)

Focused (9 suites, including both changed suites):
```
1..250
# tests 254
# pass 254
# fail 0
```

Full backend (`npm test`):
```
# tests 1795
# pass 1750
# fail 38
# skipped 7
```
Failure-name diff vs `test-records/retest-r12/final2-failures.txt` via `diff <(sort …) <(sort …)`:
**IDENTICAL — zero new / zero missing**.

Backend eslint on the four changed files: `1 problem (1 error, 0 warnings)` — the pre-existing
`no-unsafe-finally` in `topic-citation-planner.js`. Linting the four `HEAD:` copies gives the same single
error (line shifted by the added helper). **Zero new lint errors**; no pre-existing error was altered.

## 5. Live verification

See `LIVE-PROOF.md`. TEST fixture `title_gate_fix_ita315_week67` only; **2/2 generation runs used**.
Both runs with the exact prompt and "Evaluating research" selected ended `done` with
`unsupported_selection` (a valid refusal), **2 evidence pairs / 2 assessment calls** (1 before the fix),
no `invalid_decision`, no `provider unavailable`, empty row diff and unchanged fixture `updatedAt`.
No proposal applied; user drafts untouched.

## 6. Deploy / equality / caveats

Handoff §75 records the deploy and git invariant. Caveats: (a) this book is STILL refused as
`related_only` by the configured provider — the fix makes the refusal honest and auditable, it does not
manufacture support; the instructor should override with `include_anyway` or choose a book whose ToC
actually covers stakeholder needs assessment and scholarly-work appraisal; (b) one fixture/subject;
(c) six pre-existing lint errors were reported at §74; on this changed-file set only the single
pre-existing `no-unsafe-finally` appears; (d) the 361-char reason was reproduced offline and from the
captured §74 live evidence, not forced in a new live run (provider output is variable).
