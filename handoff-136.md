# Handoff §136 — judge output constrained, invented keys tolerated, gap labeled honestly

**Code:** `032bc7f5` (ONE revertible commit; docs are separate). Full evidence: `test-records/constrain-judge-output/REPORT.md`.

## What changed

1. **Primary:** assessor `callModel` opts into a provider-side `response_format: {type:"json_schema", json_schema:{name:"assessor_decisions", strict:true, schema: strictJsonSchema(zodSchema)}}`, injected through the existing `extraBody` fetch wrapper. `streamText`, progress/timeout semantics and all non-assessor paths are unchanged. Provider rejection → exact masked error log + ONE unformatted retry (no silent breakage).
2. **Prompt:** week scope alone gains `Return only the fields in the output schema; do not add fields.` appended outside the byte-pinned §112 criteria (SHA-256 `6363fdcc…`, 1,886 chars). Component/termGate prompts unchanged.
3. **Defense:** strip unknown top-level decision keys; alias `reason_short`/`reason_alt` only when `reason` is missing; tolerate null optional quote; keep strict validation of verdict/booleans/relation/reason.
4. **Retry:** exactly one budgeted re-ask (same evidence + explicit reminder + Zod issue names), counted in the existing 32-call/4-minute allowance; masked raw payloads logged with `attempt` tags and `initialRawJson` on the re-ask.
5. **Label:** `judge_decision_invalid` for schema-invalid judge decisions; `provider_unavailable` reserved for real transport/provider failures; reading-reason text distinguishes them. No UI schema change.

## Verification

- Focused suites **159/159**, eslint clean; §112 byte-pin proof green; new tests (a)–(f) in `backend/tests/ai-constrain-judge-output.test.js`.
- Live provider probe: 1 real call accepted `json_schema`, returned exactly the 7 schema keys, no invented key, verdict `supported` (`structured-probe.json`).
- L1 full/auto (shaped accessibility/e-portfolio/final-integration): job `41641edb…`, proposal `prop_c7f059…`, 9/10 non-CARE weeks cited, 7/32 judge calls, **0** invalid-decision/reask/fallback log lines.
- L2 Web-3 fill/auto: job `336270f8…`, proposal `prop_15077a…`, 9/10 cited, 7/32 calls, 0 diagnostic lines, CARE rows untouched, no new gap reasons.
- Clones only; seed hash unchanged; no off-limits draft read/written; no proposal applied; all three clones deleted (`cleanup.json`: 3 deleted, 0 remaining).

## Deploy / rollback

Code deploy: feature + `Agaseeyyy/main` + parent `main` + prod all at `032bc7f5` (FF only). After the docs-only commit all four converged to `b8d7eb8d` (FF only). Local backend standalone PID **700348**, cwd parent `backend/`, fds → `/tmp/opencode/backend-main.log`, healthz 200. Prod healthz 200, clean tree. Flags unchanged: local `.env` has both owner-enabled flags `true`; prod has `CITATION_ASSUME_CONTEXT=true`, oracle absent (as before).

Rollback: `git revert 032bc7f5` — note it also removes the honest-label improvement.

## Caveats

- Rare episodic slips are still possible; normalization/retry/logging are the backstop. No live slip occurred in the two clone runs, so re-ask/fallback are unit-proven only.
- Week-gap golden fixtures require neutralized `CITATION_ASSUME_CONTEXT`/`EVIDENCE_ORACLE_ENABLED` in the shell; with the owner's flags on, those fixtures differ identically on clean HEAD. `.env` was never edited.
- L3 spare not used (two clean runs + one diagnostic probe).
