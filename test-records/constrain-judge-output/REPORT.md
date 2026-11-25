# §136 — Constrain the judge, tolerate invented keys, label the gap honestly

**One revertible code commit:** `032bc7f5 fix(ai): constrain assessor output, tolerate invented keys, label honestly`. Docs-only follow-up is separate. No `shared/` change; no criteria/verdict/cap/flag change. User drafts off-limits were not read or written; all live work used disposable clones from harness-owned seed `oracle_smoke_web3_20261125`.

## 1. Diff summary

| File | Lines (+/−) | Change |
|---|---:|---|
| `backend/src/modules/ai/llm/llm-call.js` | 181 (+137/−44) | opt-in `schemaOptions.structuredOutput`; `strictJsonSchema()`; `response_format` via existing `extraBody`; one bounded provider-rejection fallback with exact masked error log |
| `backend/src/modules/ai/references/evaluate-topic-evidence.js` | 182 (+144/−38) | week-only only-fields clause OUTSIDE the pinned criteria; `normalizeDecision()`; masked raw previews + attempt tags; one budgeted re-ask; shared decision-application path |
| `backend/src/modules/ai/references/topic-citation-planner.js` | 28 (+24/−4) | `sawInvalidDecision` state at all four unavailable sites; gap reason `judge_decision_invalid`; distinct reading-reason text |
| `backend/tests/ai-topic-evidence-evaluation.test.js` | 31 | updated extra-key fixtures to the new tolerant semantics; strict-failure and leak assertions retained |
| `backend/tests/ai-constrain-judge-output.test.js` | 286 (new) | tests (a)–(f) |

Total: **5 files, 604 insertions, 104 deletions**. `git show --stat 032bc7f5`.

## 2. Structured output — exact shape and acceptance

Sent through the already-existing `extraBody` injector in `llm-client.js:101-123`, so `streamText`, TTFB/stall watchdogs and `maxRetries:0` are unchanged:

```js
extraBody: {
  reasoning_effort: "none",
  response_format: {
    type: "json_schema",
    json_schema: { name: "assessor_decisions", strict: true, schema: strictJsonSchema(zodSchema) },
  },
}
```

`strictJsonSchema()` is the verbatim §135 harness helper: drop `$schema`, `additionalProperties:false` on every object, make every property required (optional `quote` → `type:["string","null"]`). Opt-in flag only for the assessor (`evaluate-topic-evidence.js` `schemaOptions.structuredOutput:true`); requote and all other paths are unchanged. Tool-carrying calls never receive `response_format`.

**Live acceptance (masked, `structured-probe.json`):** one real provider call through production `generateOnce`, 1 request, `type=json_schema`, `strict=true`, `reasoning_effort=none`; provider returned exactly `["id","verdict","quote","sameInstructionalMeaning","substantiveCoverage","coverageRelation","reason"]`, 0 invented keys, evaluator verdict `supported`. No URL or key appears in the artifact. §135 had already accepted the identical option shape on 58 constrained decisions (227 decisions total, 0 invented).

**Fallback:** if the provider rejects the format, the exact error is logged (redacted, ≤800 chars) and ONE retry is made with `structuredOutput:false`. A context-limit/permanent error is never treated as a schema rejection. Unit test (f) asserts both request shapes and recovery from an extra-key payload.

## 3. Prompt clause and byte pin

- Week scope only: `WEEK_OUTPUT_FIELDS_CLAUSE = " Return only the fields in the output schema; do not add fields."` appended at `${assessmentRules}${weekClause} A direct word match is insufficient...` in the system prompt.
- Component scope and termGate are byte-unchanged; termGate keeps its original `Return only the fields in the output schema.` without the new clause.
- The §112 week criteria literal itself is untouched: SHA-256 of the extracted literal = `6363fdcca8bc7afa832fbd4f68a77e821e63cbb9e0176ba60988f6321fbab6d8` (1,886 chars), asserted by test (b). The 26-test topic-evidence suite remains green.

## 4. Normalization, retry, logging

- Strip **all** unknown top-level keys before `safeParse`; alias `subjectiveCoverage`/`substantive_coverage`, `same_instructional_meaning`, `coverage_relation`; alias `reason_short`/`reason_alt` → `reason` **only when canonical `reason` is missing/non-string**; drop explicit `quote:null` (strict schema makes optionals nullable). Verdict, booleans, `coverageRelation`, `reason` and `quote` values are never rewritten. Sibling duplicates and genuinely missing/invalid fields still fail closed.
- `stripped_decision_keys` warnings (≤5/batch) name the invented key; values never logged.
- One bounded re-ask: rejected ids, same evidence + exact Zod issue names + `Return ONLY the fields in the output schema; do not add fields`. It goes through `callModel`, so the existing 32-call/4-minute allowance counts it; a re-ask transport failure is logged and never masks the first-pass result. No recursive or unbounded retry.
- `invalid_decision` diagnostics carry `attempt:"initial"|"reask"`, masked `rawJson` (≤800 chars) and, on the re-ask, `initialRawJson`. Invented key **names** survive; values of unknown keys and long strings become `[STRIPPED]`/`[REDACTED_TEXT:n]`. 8,192-byte line cap and 10-detailed-diagnostics/batch cap preserved.
- Masked sample from the unit harness (key-shaped material neutralized):
  `{"attempt":"reask","caseId":0,"issues":[{"code":"invalid_value","path":["coverageRelation"]}],"rawJson":"{\"id\":0,\"verdict\":\"unsupported\",\"sameInstructionalMeaning\":false,\"substantiveCoverage\":false,\"reason\":\"[REDACTED_TEXT:17]\",\"reason_alt\":\"[STRIPPED]\",\"apiKey\":\"[STRIPPED]\"}","initialRawJson":"{…same masked shape…}"}`

## 5. Tests (flags neutralized to match the offline golden fixtures)

| Suite | Result |
|---|---:|
| `ai-constrain-judge-output` (new, a–f) | 6/6 |
| `ai-topic-evidence-evaluation` | 26/26 |
| `ai-week-gap-discovery` | 29/29 |
| `ai-citation-selection-refusals` | 48/48 |
| `ai-citation-overmatch-fix` | 13/13 |
| `ai-citation-unified-chain` | 9/9 |
| `ai-scaled-citation-cap` | 9/9 |
| `ai-no-reviewable-changes-fix` | 14/14 |
| `catalog-evidence-scoping` | 5/5 |
| **Total focused** | **159/159, 0 new failures** |

`npx eslint` clean on all five changed files. Full suite not run (`shared/` untouched). Note: with the owner's `CITATION_ASSUME_CONTEXT=true` / `EVIDENCE_ORACLE_ENABLED=true` left in the shell, the week-gap golden fixtures differ by design (assume-context/oracle diagnostics); the same failures reproduce on clean HEAD. `.env` was not edited.

## 6. Live verification (disposable clones, 2 generation runs + 1 diagnostic probe)

Seed `oracle_smoke_web3_20261125` hash unchanged (`clones.json`: `seedUnchanged:true`). Clones created: `constrain136_L1_fullauto`, `constrain136_L2_fillauto`, `constrain136_L3_spare` (unused). No off-limits draft was read/written. No proposal was applied.

| Run | Clone / path | Job / proposal | Result | Judge calls | Diagnostic lines |
|---|---|---|---|---:|---|
| **L1** | shaped Web-3 clone, rows 7/9/10 = accessibility / e-portfolio / final integration, `mode=full, auto=true` | `41641edb24130f6a70b94ae0` / `prop_c7f0598807ca31f3914d31f4` | `done`, 9/10 non-CARE weeks cited; row 0 `search_truncated` (retrieval, not judge) | **7/32** (0 retries) | 0 `invalid_decision`, 0 `decision_reask`, 0 `structured output rejected` |
| **L2** | Web-3 clone, `mode=segment, auto=true, includeKeys=[learning_plan]` | `336270f80b0d0381ee5bd7b1` / `prop_15077acf5862af18acc73fe4` | `done`, 9/10 non-CARE weeks cited; row 0 `search_truncated`; CARE rows 5/11 absent from mappings | **7/32** (0 retries) | 0 diagnostic lines |

Per-week receipts (row → status/reason, sources):

- **L1:** 0 unavailable/`search_truncated`; 1 complete/1 source (Full-Stack Web Development); 2 complete/3 (Pro Spring MVC with WebFlux, Full-Stack Web Development, Desarrollo de soluciones Web); 3 complete/3 (React application architecture, Middleware Architecture, Adaptive Middleware); 4 complete/1 (Learn enough HTML, CSS and layout); 6 complete/3; **7 complete/1 — What every engineer should know about digital accessibility**; 8 complete/1 (PHP & MySQL); **9 complete/3 — Full-Stack Web Development, Building a Professional Portfolio, Portfolio Design Guide**; **10 complete/3 — FULL STACK WEB DEVELOPMENT, JavaScript, Software for computer networks and web servers**.
- **L2:** 0 unavailable/`search_truncated`; 1/2/3/4/6/7/8/9/10 all `complete` with 1–3 sources each (Web-2-3, middleware, HTML/CSS, PHP & MySQL, Spring Boot/React, Database systems). No new gap reasons appear; no `provider_unavailable`, no `judge_decision_invalid`.

Both `citation_plan` events report `9 complete, 0 partial, 0 without support, 1 uncovered component(s)` and assessment `7/32` within 46–49 s of 240 s. Cap/CARE/exclusivity/verdict semantics unchanged. Raw log excerpts for L1/L2: `L1-backend.log`, `L2-backend.log` (zero markers). Structured-output request evidence: `structured-probe.json`. L3 spare was not needed (2-run budget sufficient). All three throwaway clones were deleted afterwards (`cleanup.json`: `deleted:3, remaining:0, seedUnchanged:true`); no proposal was applied and no user draft was touched.

## 7. Deploy convergence

| Check | Result |
|---|---|
| FF pushes | `3cbebd63..032bc7f5` to `Agaseeyyy/fix/concept-match-judge-tier` and `Agaseeyyy/main`; no force |
| Refs after `git fetch` | at code deploy: feature = remote main = parent `main` = `032bc7f5082ebc8c0d93918c6a98ff4c106a52a0`; after the docs-only commit all four converged to `b8d7eb8dd01b8e332f89438ba4cc9f5e638891c4` |
| Parent checkout | FF-merged; pre-existing user modifications/untracked files untouched |
| Local backend | restarted from parent `backend/` as standalone PID **700348** (old `--watch` supervisor stopped); `/proc/700348/fd/{1,2}` → `/tmp/opencode/backend-main.log`; `GET /api/v1/book-lookup/healthz` → **200** |
| Local flags | `backend/.env`: `CITATION_ASSUME_CONTEXT=true`, `EVIDENCE_ORACLE_ENABLED=true` — unchanged |
| Prod | `git log -1` on `my oracle vps:/home/ubuntu/projects/syllabus-system` = `032bc7f5` at code deploy (subject matched code commit); after the docs push auto-deploy converged to `b8d7eb8d`, `DIRTY=0` both times; public `https://cspc-sam.agatech.dev/api/v1/book-lookup/healthz` → **200** |
| Prod flags | `CITATION_ASSUME_CONTEXT=true` in prod `backend/.env`; `EVIDENCE_ORACLE_ENABLED` absent from prod `.env` and pm2 env — unchanged from pre-deploy state (owner-enabled flag untouched locally; prod oracle remains off) |

## 8. Rollback

`git revert 032bc7f5` (one revertible code commit) restores strict validation without normalization/retry and also removes the honest `judge_decision_invalid` label. Push revert FF to feature + main; parent/prod auto-converge; restart local backend. Docs-only commit may stay.

## 9. Caveats

- Structured output was accepted live once here (and 58 times in §135); the historical slip is rare and clustered, so a rare episode remains possible. Tolerant normalization + one re-ask + raw logs are the defense in depth.
- No live invalid decision occurred in L1/L2, so the re-ask/fallback paths are proven by mocked unit tests, not by a live slip. No live retry lines to show.
- Extra `response_format` schema adds request bytes (the strict decision schema is small) and normalization adds negligible CPU; no measurable latency regression was observed (46–49 s assessment wall, similar to prior runs).
- Row 0's `search_truncated` in both runs is a retrieval-path label, not a judge failure; it is expected under the unchanged week-gap discovery bounds.
- L2 coverage (9/10) is not strictly comparable to older Web-3 baselines with different shaping; it shows no degradation and no new reason codes.
