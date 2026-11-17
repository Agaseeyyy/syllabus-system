# Breadth batch 3 — 26 live generation runs

Executed 2026-11-17 against HEAD `bd8f7393` (search fail-closed fix), backend :5000,
DB `syllabus_catalog_prod_clone_20261103`. **TEST-ONLY**: no applies, no code changes,
no DB writes beyond what the generation endpoint itself persists. All proposals remain PROPOSED.

- `specs/` — the 26 request specs (payload templates, in run order).
- `runs/<TAG>/` — per-run `payload.json`, `terminal.json`, `events.json`, `proposal.json`,
  `result.json`, `timings.json`, `quality.json`, `notes.md`.
- `runner.cjs` — single-run driver (draft read → POST → poll → record).
- `batch.cjs` — sequential driver with 75 s gaps, proactive cookie refresh, retry-on-auth.
- `quality.cjs` — per-run quality extraction (LP fill, refs, Koha links, placeholders).
- `notes.cjs` — writes `notes.md` per run with curated findings + rubric.
- `gen-specs.cjs` — emits the 26 specs.

## Outcome

| Verdict | Count | Runs |
|---|---|---|
| PASS | 8 | F1-IT101, F3-IT101-LP, F4-IT101-MULTI, F6-IT101-SEQ1, F6-IT101-SEQ2, F1-RESEARCH, F3-RESEARCH-REF, F1-PROGRAMMING |
| PASS with finding | 3 | F2-IT101, F4-CAPSTONE-MULTI, F3-PROGRAMMING-COUNT (clarification fired correctly) |
| FAIL — scope defect | 2 | F2-RESEARCH, F2-CAPSTONE (full mode silently narrowed to references-only) |
| FAIL — silent no-op | 1 | F5-PROGRAMMING-EDIT (empty change set + clarification not propagated) |
| FAIL — correct refusal | 4 | F5-RESEARCH-EDIT, F3-CAPSTONE-EXCL, F2-NETWORKING, F3-NETWORKING-EXCL |
| FAIL — correct duplicate guard | 1 | F3-NETWORKING-TAG |
| BLOCKED — fixture gap | 7 | F2-BSCS, F3-BSCS-REF, F4-BSCS-MULTI, F2-BLIS, F1-BLIS-FULL, F3-BLIS-REF, FIL-BLIS |

PROPOSED delta: **86 → 100 (+14)** (13 recorded proposals + 1 orphan from an auth-expired retry).
Generation wall time (19 executed runs): **11.8 min**; full batch wall time ~46 min.
