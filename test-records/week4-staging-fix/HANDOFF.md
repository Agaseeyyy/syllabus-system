# §118 — Handoff (next free section after §117)

## What shipped

One revertible code commit **`f32e7b94`** (`fix(ai): stage compound-week catalog evidence in the §113 relaxed pass`) plus this docs commit. Week 4 — the last auto-fillable gap on the owner's demo draft — now stages the §116-enriched Full-Stack book, is `supported`, and is cited in **W1/W2/W3 (3/3)** with the verbatim quote `6.4 Building REST APIs with Express.js 5.3 Routing and Navigation Contents: 8.2 Fetch API / Axios for HTTP Requests` and the Zenodo DOI `10.5281/zenodo.17797670`.

No judge/criteria (§112 byte-identical), embedding, schema, `ai_config`, draft or evidence-oracle change. `CITATION_ASSUME_CONTEXT` stays off. Full detail: `REPORT.md`.

## Diagnosis in one line

The exact compound Week-4 query ANDs every term: contents path = 0 rows, vector rank 24 in `OPEN_ALEX` (depth 20 misses it; floor 0.18 is not the binder), and campus-first ranking would still keep it outside K=5. Simple constituent queries stage it (`Express.js` → rank 1, `What is Express.js` → rank 2).

## Mechanism

- Bounded parallel constituent discovery in the §113 relaxed pass (≤5 lines, same depth 20 / floor 0.18 / per-week timeout), merged into the same pool and the same judge stage.
- Score-before-campus ranking **for compound weeks only**; every other week keeps `rankBundles` byte-for-byte.
- Staging-shortfall (`shortlist_truncated`) weeks explicitly reach the same relaxed pass with the same events; §66 eligibility and every terminal reason label untouched.
- Judge calls unchanged: one 5-case batch per week; worst case still 19 + 8 = 27 ≤ 32 and 4 minutes.

## Files

- `probe.cjs` / `probe.json` / `probe.log`, `vector-probe.cjs` / `.json`, `rank-probe.cjs` / `.json` — read-only discovery/rank trace.
- `clone.cjs`, `run.cjs`, `make-receipts.cjs`, `W1-*`, `W2-*`, `W3-*`, `receipts.json` — three fresh-clone §108 runs, no applies, source hash unchanged.
- `REPORT.md`, `HANDOFF.md` — this record.

## Live summary

| Run | Clone / proposal | Plan | Calls | Week 4 |
|---|---|---|---|---|
| W1 | `w4s_w1_web3_20261125` / `prop_d22102667bc5baa0be95d6ef` | 9 complete / 1 uncovered | 24/32, 66 s | supported + cited |
| W2 | `w4s_w2_web3_20261125` / `prop_b1cd96c6aa741a02503bdff1` | 8 complete / 2 uncovered | 23/32, 59 s | supported + cited |
| W3 (LP-only) | `w4s_w3_lponly_20261125` / `prop_6d8350c9435e45000ce0fda9` | 9 complete / 1 uncovered | 21/32, 60 s | supported + cited |

Weeks 2–3 retained; Weeks 7–8 honestly refused; CARE untouched; caps ≤3. Week 5–6 remains variance-prone (empty in W2, cited in W1/W3).

## Tests / gates

13/13 relaxed-pass (6 new), 166/166 focused across all named suites, 0 new failures, §112 byte-pin green, eslint clean on changed files. No full suite (no `shared/` change).

## Deploy / rollback

Code FF-pushed `6b61e6e2..f32e7b94`, no force; parent `main` merged (`52f367ac`), docs commit merged after. Production `:5000` PID **158815 → 269182**, stdout/stderr → `/tmp/opencode/backend-main.log` (`/proc/269182/fd/{1,2}` verified), one healthz → **200**.

Rollback: `git revert f32e7b94`. Kill switches `REFERENCE_RELAXED_SECOND_PASS` / `CITATION_UNIFIED_CHAIN` unchanged. No restore needed — the §116 enrichment remains in place and is the evidence source.

## Caveats

Three live runs on one available course shape (other named READ-ONLY drafts are absent from this DB); W3 is a narrower section-scope discriminator. Fan-out caps at five constituent lines and the existing relaxed wall budget. Week 4 was stable 3/3, but judge nondeterminism still rotates competing titles in other weeks.
