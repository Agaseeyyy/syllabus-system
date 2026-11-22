# Multi-book partial success — §81

Repo HEAD at start `477b0f99` · clone `cmwr92abv00017useulr8rafz` · DB `syllabus_catalog_prod_clone_20261103` · backend `:5000` / frontend `:3000` · 2026-11-22.
Instruction (all five submissions): `add reference citation for week 6-7 in the learning plan.` — segment `learning_plan`, `exclusiveBooks: true`. No applies; source draft read-only.

## 1. Root cause / diff

The O4 evidence (`test-records/oates-live-2026-11-22/O4-*`, job `27a892e1c42460063cdca44a`) showed the bounded value-generation path in
`backend/src/modules/ai/generation/operation-run.js`:

* attempt 0 emitted Oates + Case Studies and omitted Requirements Engineering → `missingSelectedBooks()` steered a repair;
* attempt 1 still omitted Requirements Engineering → the finalizer threw `failure("…could not all be added…", "INVALID_GENERATION")`;
* result: `failed`, `reasonCode: INVALID_GENERATION`, **0 operations**, no proposal, "Your saved content has not changed."

That is an all-or-nothing verdict after a partial success: two verified, policy-eligible, exclusive-mode selected books were already in the emitted cell, and both were thrown away with the one missing book.

**Change (3 source/test-code files):**

| File | Change |
|---|---|
| `backend/src/modules/ai/generation/operation-run.js` | Split the proposed reference text from the pre-existing cell (`referenceProposedText`). On repair exhaustion, when **≥1 emitted selected book is new to the cell** and some selected books are still missing, build the existing `unsupported_selection` question (`bookIds`/`titles` = missing only, `supportedBookIds` = present, `reason: requested_addition_count_unmet`, fixed options, `selectionSource: "instructor"`), attach it to the group metadata, emit a `partial_fulfillment` event, and let the normal apply/validate path commit the subset. Return `selectionShortfall` from `runOperationUpdate`. Zero additions still throw the byte-identical `INVALID_GENERATION` terminal. |
| `backend/src/modules/ai/ai.service.js` | Capture `selectionShortfall` from the engine, prefer its question for `proposal.clarification`, and after integrity validation set `requiresClarification: true` + the engine's honest prompt (`Added X; these selected books could not be added: Y. Choose what to do.`) even though the proposal has reviewable operations. The zero-match/empty-change-set clarification path is unchanged. |
| `backend/tests/ai-multibook-partial-success.test.js` (new) | 4 deterministic tests (see §2). |

Unchanged by design: judge/evidence rules, `matchesFormattedCitation`, exclusive-mode guards, duplicate/identity gates, year window, quotas, the single-book `include_anyway` flow, `validateProposal` ordering, and the full/chunked generation path. No `ai_config`, migration, template change or history rewrite.

## 2. Partial-success rule

Let `S` = policy-eligible instructor-selected catalog books, `C` = the saved references cell text, `V` = the model's emitted reference value text, `M` = selected books in neither `C` nor `V` (computed by the existing `missingSelectedBooks`).

| Case | Behavior |
|---|---|
| `M = ∅` (all added) | Normal proposal, no question, no flag. |
| `M ≠ ∅`, `V ∩ S \ C ≠ ∅` (≥1 added) after repair exhausted | Commit `V` verbatim as a normal `REFINE` group; attach `unsupported_selection` with `bookIds`/`titles` = `M` only; `requiresClarification: true`; honest prompt. |
| `M ≠ ∅`, nothing in `V ∩ S \ C` | Existing terminal `INVALID_GENERATION`, 0 operations, original message. |

Repair is still attempted first (attempt 0 always steers); partial success is only chosen when repair is exhausted. A re-emitted line already in `C` never counts as an addition.

## 3. Tests / gates

* **New unit tests** — `backend/tests/ai-multibook-partial-success.test.js`: **4/4 pass**.
  1. 3 selected / 2 added / 1 missing → one group, 2 citations kept verbatim, card `bookIds = [gamma]` and `titles = {gamma}`, `supportedBookIds = [alpha,beta]`, all fixed options, `selectionSource: instructor`, prompt matches `Added …; these selected books could not be added: … Gamma … Choose what to do.`, card persisted on `group.metadata.clarification`, no `failed` event.
  2. 3/3 added → 1 op, no `selectionShortfall`, no group card, single value-generation call.
  3. 0/3 added → `INVALID_GENERATION`, `requiresClarification === false`, message contains `could not all be added` and `Still not added after repair`.
  4. pre-existing + duplicate + unsupported mix → only the missing book in the card, no duplicate citations after the existing value-gate dedup.
* **Focused 14-suite run** (13 §80 suites + new file): **231 tests, 229 pass, 2 fail** — both verbatim baseline names (`Real Learning Plan fields append three distinct rows…`, `RF01/RF02: reference generation grounds three additions…`). **Zero new / zero missing** vs `test-records/retest-r12/final2-failures.txt`. Log: `focused.log`.
* **FULL backend** (`npm test`): **1847 tests, 1802 pass, 38 fail, 7 skipped**. Failure-name diff vs `test-records/retest-r12/final2-failures.txt`: **zero new / zero missing (38 = 38)**. Logs: `full-backend.log`, `backend-failures.txt`.
* **eslint** on the three changed files: **clean, exit 0** (`eslint-changed.log`).

## 4. Live verification — clone only, 5 submissions

Harness: `lib.mjs`, `run-one.mjs`, `fixture-clone-draft.json`, per-run `L*-job.json` / `-proposal.json` / `-diagnostics.json` / `-meta.json` / `-poll.log` / `-submit.json`, normalized `runs-summary.json` (read-only `build-summary.cjs`).

| Run | Book(s) | Job | Proposal | Terminal / reason | Ops | Clarification (missing / supported) | Week 6–7 row diff |
|---|---|---|---|---|---|---|---|
| **L1** | Oates + Case Studies + Reqs | `a646c6a4e98f84fb9bb45752` | `prop_a1031c02c867907f019dc350` | `done` | 0 | `unsupported_selection` / `requested_addition_count_unmet`; missing `[Reqs, Oates]`, supported `[Case Studies]`; prompt "2 selected book(s) could not be supported…" | `before ""` → `after ""` (unchanged) |
| **L1-retry** | same, fresh `requestId` | `5bb6a41b1a7e989282d4940a` | — | `failed` / `INVALID_GENERATION` | 0 | none | unchanged. Error: `No output generated … (provider: Cannot connect to API: other side closed)` — **provider transport drop, not a pipeline verdict**. |
| **L2** | Oates + Case Studies | `a99cfb97054fd9ada75ff3a4` | `prop_38c95ce45853a145a286064d` | `done` | 0 | `unsupported_selection`; missing `[Oates]`, supported `[Case Studies]` | `""` → `""` |
| **L3** | Reqs only | `f48157170a35d70f737ae031` | `prop_b5a30d7ebafe021de789497b` | `done` | 0 | `unsupported_selection`; missing `[Reqs]`, supported `[]`; 0 ops — honest refusal preserved | `""` → `""` |
| **L4** | Case Studies only | `e2f3384778affdea35326c16` | `prop_e1b737e43ed558b7ec0dc665` | `done` | **1** | none | `""` → **full APA + Koha biblio 11734 citation** |

Durations: 27.3 s / 36.8 s / 36.1 s / 41.6 s / 36.5 s. Every proposal is `PROPOSED`; no apply call was made.

### Against the requested L1–L4 expectations

* **L3 ✓** — Reqs alone: honest `unsupported_selection`, 0 ops, unchanged cell (same shape as earlier O1c).
* **L4 ✓** — Case Studies alone: 1 verified operation, Week 6–7 references written, no clarification.
* **L2 ✗ (honest, not a regression)** — with Oates + Case Studies the model emitted both on the first generation, so the operation-run shortfall branch was never entered; the **existing evidence gate** then withheld Oates (the same book the earlier O4 report found unsupported in every live judge replay), leaving Case Studies supported and Oates in the card. Oates-only support is a judge decision this change deliberately does not alter.
* **L1 ✗ for the stated 2-citation shape** — the repair call emitted **all three** books (event `operation_ready: 1 operation(s) validated`), so again the new operation-run branch was not reached; the evidence gate then accepted only Case Studies and carried Reqs + Oates as the question. The retry hit a transient provider transport drop before any verdict. No run returned the O4 shape (`2 emitted, 1 missing after repair`) within the 5-run budget.

**Therefore the live batch does NOT demonstrate the new branch end-to-end.** It does confirm the surrounding invariants: a `done` proposal with a clarification card is produced instead of a terminal failure, no unsupported book is silently committed, the single supported book path is unchanged (L4), and the zero-ops honest refusal is unchanged (L3). The new branch is proven deterministically by unit test 1, which reproduces the exact O4 shape (3 selected / 2 emitted / 1 missing after repair).

## 5. Clone / source safety

`snapshot-before.json` and `snapshot-after.json` are identical: clone `updatedAt 2026-11-22T03:00:54.859Z` / `DRAFT`, source `updatedAt 2026-11-21T05:35:45.967Z` / `DRAFT`. No apply endpoint was called; all proposals stayed `PROPOSED`. No `ai_config`, template, migration, force push or history rewrite.

## 6. Caveats

* The judge is model-dependent. L1/L2 outcomes are honest evidence-gate results, not evidence that the new branch failed; they simply did not exercise it.
* `clarificationEventText()` on the existing finalize path still says "could not be supported by the evidence review". For an evidence refusal that wording is accurate; the new engine branch emits its own `partial_fulfillment` event with the honest "Added X …" text.
* The card's static copy ("was not supported by evidence") is reused verbatim per the instruction to attach the existing `unsupported_selection` clarification; the proposal-level `clarificationPrompt` is the honest one from the engine.
* A multi-book shortfall with a reviewable subset sets `requiresClarification: true` on the in-memory proposal post-validation (the persisted record derives the card from group metadata), matching the existing clarification persistence model.
