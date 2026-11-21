# §75 live verification — TEST fixture only (2026-11-21)

DB `syllabus_catalog_prod_clone_20261103`. Backend `:5000`, frontend `:3000`, both from the parent
worktree fast-forwarded to code commit `925cef623c719880ba4ee26f5913090c346f481b` before the runs
(`node --watch` restarted `server.js`; `Backend running on 0.0.0.0:5000` in the log).
TEST fixture `title_gate_fix_ita315_week67` (clone of `cmwpebpk50002llsenicbemes`, stale
`_referenceMapping`/`_referenceReview` stripped, `academicYear` changed to `2028-2029` for the
active-draft unique index). User drafts `cmwpebpk50002llsenicbemes`, `cmwpu9vpe0001qsse6ebwghd8`
were never written to; no proposal was applied. **Generation runs used: 2/2.**

## Exact prompt (both runs)

`add reference citation for week 6-7 in the learning plan`, with
`selectedBookIds: ["cmu1m3l4n05akf18klfmhrm7n"]` ("Evaluating research"), `exclusiveBooks: true`,
`mode: full`. Request payload: `L1-payload.json` (written by `live-run.mjs` into `/tmp/opencode/bundle-reason-fix`).

| run | job | proposal | terminal | terminal reason | evidence pairs / assessment calls | citation |
|---|---|---|---|---|---|---|
| L1 | `68c72033ac4e81195f82cf4d` | `prop_99cc2f60c17baa13b547ab3c` | `done` | `unsupported_selection` / `requested_addition_count_unmet` | **2 / 2** | none (valid refusal) |
| L2 | `8f79c9304de86bbe4aeb5c82` | `prop_58797130a82d03b9c6ad24d8` | `done` | `unsupported_selection` / `requested_addition_count_unmet` | **2 / 2** | none (valid refusal) |

Terminal `citation_plan` event (verbatim, both runs):
```
citation_plan: Component-level citation planning: 0 complete, 0 partial, 1 without support,
  1 uncovered component(s). Searches: 0 campus, 0 backup; 2 evidence pair(s).
  Assessment calls: 2/32; elapsed 2s/240s.
```
At the pre-fix commit the same prompt produced **1 evidence pair / 1 assessment call** on
`catalog_title` alone (§74 `L1-run4-console.txt`). The doubled pair/call count is the live signature of
the title being judged ALONGSIDE the ToC instead of instead of it; the offline driver
(`offline-after.txt`) shows the exact bases `["catalog_title","catalog_contents"]`.

## Verbatim reason-handling proof (live logs)

`L1-backend-log.txt` + `L2-backend-log.txt` contain **zero** occurrences of `invalid_decision`,
`malformed`, `repaired_reason` or `provider unavailable`:
```
$ grep -icE 'repaired_reason|invalid_decision|malformed|provider unavailable' L1-backend-log.txt L2-backend-log.txt
L1-backend-log.txt:0
L2-backend-log.txt:0
```
The provider returned a valid-length reason on both live runs, so no repair was needed live; the
361-char repair path is proven verbatim offline (`reason-handling-proof.json`, §3 of `REPORT.md`) and
from the captured §74 live evidence, which logged `too_big` / `invalid_decision` → `provider_unavailable`.
The terminal payload contains **no** `unavailable`, `provider unavailable`, `invalid_decision` or
`related_only` string:
```
$ grep -oiE 'unavailable|provider unavailable|invalid_decision|related_only' job-L1.json | sort | uniq -c
(no output)
```

Clarification carried on the proposal (L1, verbatim subset):
```json
{"kind":"unsupported_selection","reason":"requested_addition_count_unmet",
 "bookIds":["cmu1m3l4n05akf18klfmhrm7n"],"supportedBookIds":[],
 "options":["exclude","move_to_additional","include_anyway"]}
```

## No applies / draft integrity

- `L1-row-diff.json` / `L2-row-diff.json`: Week 6–7 `diff: []`; references cell stayed empty.
- No apply call was issued; both proposals remain `PROPOSED` only.
- Fixture before/after: `"updatedAt"=2026-11-21 22:49:43.385`, `md5(contents)=fa52ec14057730d13ea18050f1e9e2c0` — byte-identical.
- User drafts: `cmwpebpk50002llsenicbemes` `updatedAt=2026-11-21 05:35:45.967`,
  `cmwpu9vpe0001qsse6ebwghd8` `updatedAt=2026-11-21 04:18:42.353` — unchanged.

## Expected unchanged outcome for this book

The configured provider still classifies the compound Week 6–7 scope as adjacent coverage
(`related_only`) for "Evaluating research". That verdict is now surfaced as an honest, bounded
`unsupported_selection` refusal instead of being hidden behind `invalid_decision` → `provider unavailable`.
No rule was weakened to force an acceptance. The instructor should use `include_anyway` if they accept
this source, or select a book whose ToC actually covers stakeholder needs assessment and critical
appraisal of scholarly works in computing.
