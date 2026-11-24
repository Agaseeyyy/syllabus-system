# §115 — Handoff (next free section after §114)

## What shipped

One revertible code commit `1bbbfc9a` (default-OFF, production-inert) + this docs record. `CITATION_ASSUME_CONTEXT=true` temporarily relaxes the evidence floor for **still-empty LP weeks after every normal evidence round**: a book is accepted when a DISTINCTIVE term from the week's own topic text literally appears in its title/description/record chunk. No judge criterion, gate string, retrieval score, embedding, `shared/` schema or selected-book gate was edited. Accepted entries are marked `assumed_context` in proposal diagnostics and announced in the events panel.

## Files

- `backend/src/modules/ai/references/assume-context-citation.js` (new) — tokenizer, stopwords, term matcher, similarity ranking, marked support builder.
- `backend/src/modules/ai/references/topic-citation-planner.js` — flag read (per call, `weekGapEnv`), pool capture in §66/§113/sweep rounds, LAST-resort acceptance, event/summary audit.
- `backend/src/modules/ai/generation/reference-postprocess.js` — `assumeContext` into existing proposal diagnostics.
- `backend/tests/ai-assume-context.test.js` (new) — 7 focused tests.
- `test-records/assume-context/` — `REPORT.md`, `receipts.json`, `L1-*`/`L2-*` job artifacts, harness, `pre-stopword-fix/` + `pre-final-stopwords/` noise iterations.

## Gate table

| gate | ON behavior |
|---|---|
| flag | absent/false ⇒ byte-identical §114; only literal `true` enables |
| eligibility | week scope, non-CARE instructional, saved-empty, not unavailable/budget-blocked, still zero supported |
| term | dotted tech names + ≥4-char / digit / camelCase / acronym / `SHORT_TECH`, minus STOPWORDS (full list in `REPORT.md §2`) |
| match | case-insensitive whole-token literal in title/subtitle, description, or retained chunk |
| rank/cap | existing `similarity` desc; ≤3 per week, re-checked at acceptance; dedupe by book id |
| judge | skipped **only** for assumed entries (`method:"direct_phrase"`); §112 strings untouched |
| marking | `assumed:true`, `assumedReason:"context_assume_term_match"`, `assumed_context: matched "<term>" in record; not evidence-verified` |
| event | `grounding_gap` INFO `Assumed-context match for <week>: "<title>" matched on "<term>" (evidence floor relaxed).` |

## Verification

- Flag OFF: 26 + 29 + 48 + 14 + 9 + 9 pinning tests green; eslint clean.
- Flag ON: 7 new tests green (acceptance/marking/event, noise guard, cap, additivity, flag-off never invokes bypass, zero extra judge calls, §112 string pin).
- Live L1 `prop_68a5c68f78fa9363e72d170c` / L2 `prop_353a9a857c2d531801ac9d72`: target Full-Stack record landed Weeks 2–3 (L1) and Week 4 (both); Week 7–8 received one `templating`-term book; judge calls 22/32 and 24/32. Verbatim per-cell receipts in `REPORT.md §5` and `receipts.json`.

## Rollback / flip

- Revert: `git revert 1bbbfc9a`.
- Runtime kill switch: remove flag / `false` + restart.
- To enable production (owner's informed go decision): add `CITATION_ASSUME_CONTEXT=true` to **parent** `backend/.env` + restart `:5000`; verify healthz 200. **No production restart or `.env` change was made in this task** — `:5000` PID 158815 kept running; candidate `:5001` PID 189510 stopped after L1/L2.

## Caveats

- Assumption is a claim, not verified evidence; the honesty is in markings/events, not in the rendered cell (zod-strict row mapping, `shared/` untouched).
- Nondeterminism: co-cited books and verified-vs-assumed split vary between runs (L1 Weeks 2–3 assumed; L2 same cell verified). Do not demo as deterministic.
- Week 7–8 is not strictly EJS-empty because `templating` is an approved distinctive term (see REPORT C1).
- Selected/exclusive-book route unchanged; no applies; source draft read-only and hash-verified.
