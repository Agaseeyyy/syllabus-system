# Controlled controller-level multi-book partial-success contract (§84)

Repo HEAD `b88908b3` (feature/user-book-selection, parent main `b88908b3`).
Artifacts: `test-records/controller-test/`. No live model calls, no applies,
no DB writes to a real draft, no judge/evidence-policy/cap/UI change.

## Goal

Force the exact live O4 shape deterministically and prove it end-to-end through
the real controller chain:

- 3 instructor-selected books: Oates `cmu1l8hb902zuf18kkqey5d7g`, Case Studies
  `cmu1poagp0c6lf18kcsys135p`, Requirements Engineering `cmtsgcsbb008zcz8kjjm3tzml`.
- Model emits a `learning_plan` REFINE value with Case Studies + Oates, omits
  Requirements Engineering (attempt 0 and the repair attempt 1).
- Judge supports Case Studies, refuses Oates (planner mapping stub).

## Test design and stubs

New permanent test: `backend/tests/ai-multibook-controller-contract.test.js`
(6 tests). Only two external decisions are stubbed:

1. **Model boundary** — `deps.callModel` answers the scope-plan prompt
   (`Resolve an instructor…`), the read-only verify prompt, and the bounded
   value-generation prompt. The value is drawn from a fixed per-attempt list,
   so the "emitted 2 / omitted 1 after repair" trajectory is guaranteed, never
   model luck.
2. **Evidence/judge boundary** — `require.cache` replacement of
   `topic-citation-planner.planWeeklyCitations` returns a controlled row mapping
   whose `sources` are the judge-supported subset; `bookLookup.resolveCatalogCandidates`
   resolves lines by **biblionumber catalog ID** (never by title text).

The real chain runs unchanged: `updateRun.runAuthorizedUpdate` (v3) →
`operationRun.runOperationUpdate` → `finalizeScopedCitationGroups` →
`proposalService.createProposal` / `validateProposal` / `fromRecord`
(persisted clarification) → the service's deterministic
`requiresClarification` composition. The finalizer itself is never stubbed;
only its inputs.

## Production fix (the test exposed a real contract gap)

**Before the fix** the two mechanisms produced two different cards: the
bounded path's question named only the omitted book `[Requirements Engineering]`
(the engine checks string presence, so the emitted Oates counted as "present"),
while the finalizer's question named only the judge-refused book `[Oates]`. The
finalizer overwrote `group.metadata.clarification`; `ai.service.js` preferred
the engine question for `proposal.clarification`. The single persisted card
therefore named **one** of the two unfulfilled books — not both. This is the
multi-book/finalizer contract gap, not a judge-policy change.

Minimal fix:

- `backend/src/modules/ai/generation/reference-postprocess.js` — new
  `withEngineMissingBooks()` helper. At the start of each group the bounded
  path's `unsupported_selection` question is captured before it is rewritten;
  its `bookIds` are resolved against `options.priorityBooks` and appended to
  the judge's `requestedBooks` in both the partial-fulfillment and the
  zero-match question builders. `sources` (hence `supportedBookIds`) still
  comes only from the judge's mapping — no evidence verdict changes.
- `backend/src/modules/ai/ai.service.js` — prefer the finalizer's merged
  question when present (fall back to the engine question when the gate had no
  question), so the in-memory `proposal.clarification` and the persisted group
  card agree.

## Exact expected vs actual (O4 shape)

| Field | Expected | Actual (post-fix) |
|---|---|---|
| Operations | 1 | 1 (`group_1`, `document_operations`) |
| Cited ID in cell | Case Studies `...biblionumber=11734`, verbatim | `Russ-Eft, Darlene F, Sleezer, Catherine M. 2020. Case studies in needs assessment. SAGE. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11734.` present once |
| Oates citation | absent (evidence-refused) | absent |
| Reqs citation | absent (never emitted) | absent |
| `clarification.bookIds` | `[cmu1l8hb902zuf18kkqey5d7g, cmtsgcsbb008zcz8kjjm3tzml]` | identical (both in-memory and persisted) |
| `clarification.supportedBookIds` | `[cmu1poagp0c6lf18kcsys135p]` | identical |
| `clarification.reason` / `options` | `requested_addition_count_unmet` / fixed 3 | identical |
| `requiresClarification` | `true` | `true` |
| Terminal | no `INVALID_GENERATION`, no 0-op failure | no failure event, `valid: true`, 1 op |

Engines' own intermediate cards (proving both mechanisms fired): engine
`selectionShortfall.question.bookIds = [Requirements Engineering]`;
finalizer `partialFulfillment.question.bookIds = [Oates, Requirements Engineering]`.

## Pass/fail per variant

| Variant | Result |
|---|---|
| O4 shape (2 emitted, 1 refused, 1 omitted) | PASS — 1 op, Case Studies only, card `[Oates, Reqs]`, `requiresClarification: true` |
| All 3 supported | PASS — 3 citations in cell, no clarification, 1 op |
| Only unsupported books emitted | PASS — zero-match branch, 0 ops, unchanged cell, honest refusal, card reachable for `include_anyway` (names all 3 unfulfilled books) |
| Humanized + raw pair (`Russ-Eft et al.` vs full authors) | PASS — deduped to one canonical Case Studies citation |
| Duplicate catalog ID (raw line twice) | PASS — one citation, no duplicate op |
| Look-alike, different biblionumber (11735) | PASS — refused by identity, no proposal commits it |

## Gates

- New suite: **6/6 pass** (`new-suite.tap`).
- Focused 14 suites: **312 tests, 312 pass, 0 fail** (`focused-suite.tap`);
  failure-name diff vs `test-records/retest-r12/final2-failures.txt`: **zero new**.
- FULL backend `npm test`: **1868 tests, 1823 pass, 38 fail, 7 skipped**
  (`full-backend.tap`); failure-name diff vs baseline: **zero new / zero missing
  (38 = 38)** (`full-backend-failures.txt`).
- Backend eslint on all three changed files: **clean, exit 0**.

## Deploy state

Production code changed → deploy required. See `DEPLOY-VERIFY.md` in this
directory for the verbatim git invariant and VPS runtime checks.

## Caveats

- The planner/evidence stub decides support directly; the real assessor/model
  judge is not exercised here. The test proves the **contract and finalizer
  wiring**, not the judge's verdicts (unchanged by design).
- No live clone run was used: the whole point is to remove model luck from the
  O4 reproduction.
- The zero-match card names all three selected books (two emitted-but-refused
  plus the omitted one); that is the merged "every selected book that did not
  make it" set, not a change to which books the judge refused.
