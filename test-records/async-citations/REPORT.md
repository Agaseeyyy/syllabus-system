# §145 — async citations as two immutable proposals

**Numbers first.** Content proposal **45.7 s / 46.9 s** (L1/L2) — inside the 45–60 s target. References proposal **+75.3 s / +70.4 s later** (121.0 s / 117.3 s total) — slower than the ~40 s aspiration because the deferred pass spends 66–75 s in the existing week-gap/judge chain. Both applies returned **200/200** in order. Coverage **10 non-CARE mapped, 9 cited, 9 complete, CARE untouched**, only `shortlist_truncated`. Variance L1↔L2: content **2.6 %**, references gap **6.9 %** (<15 %). Code commit **`5c3ad619`** (one revertible commit), FF-pushed to `fix/concept-match-judge-tier` + `Agaseeyyy/main`, parent FF-merged, prod auto-deployed (`5c3ad619`, `DIRTY=0`, healthz 200). Flag `AI_ASYNC_CITATIONS` **absent in prod and local env (false)** — recommendation: **do not enable** until the references phase is brought closer to ~40 s. DB `syllabus_catalog_prod_clone_20261103`; `CITATION_ASSUME_CONTEXT=true`, `AI_JUDGE_CONCURRENCY=4`, oracle absent, `AI_ASSISTED_FILL` absent; four clones created and deleted, seed hash `d22cea1c…` unchanged; no off-limits draft opened, written or applied. Keys masked; no credential in any artifact. English.

## 1. Mechanism chosen, and why

**Backend background continuation inside the same job (option b), not a follow-up endpoint.** `ai.service.js` skips the in-pass `planSectionReferenceCitations` on the durable fresh-generation fill/segment route when the flag is on, still runs the cheap placeholder scrub, persists the content proposal, and calls `onContentProposal`. The controller marks that job `done` immediately (so the UI shows the content proposal at content latency) while the same async invocation continues: it runs the **same planner** over a clone of the content proposal's proposed rows, with the **same untouched `assessmentRun` / `catalogEvidence` / caps / events**, then persists a **second `syllabus_ai_update` PROPOSED proposal** and attaches it to the already-done job via `jobStore.attachReferencesProposal`.

Why this option: it reuses the single `POST/GET /ai/generate-syllabus` contract, the existing pending list, and the existing apply endpoint; both proposals are immutable (no mutation of the first); no new route, no second generation, no re-fetch of catalog evidence. A follow-up job (option a) would have to recreate the per-request assessment/catalog state and would risk a second content generation. The second proposal automatically appears in `GET /:id/ai-updates/pending` with **no backend-only UI change needed**; however the live review surface still needed a small frontend addition (below), because the existing hook only holds one proposal and does not poll after `done`.

**Shape of the second proposal:** one `REFINE` / `authorization.mode="cells"` group per learning-plan loop, patches containing **only the `references` cell** (`{"0":{"references":…}}`). It never writes topic text. Group metadata carries the same `referenceMapping` / `referenceReview` / `referenceEvidence` / `contextReadKeys` / `citationRequest` as today's fill group, plus `asyncCitations: {phase:"references", contentProposalId, deferredFromRequestId}`. No `requestId` (no one-request replay collision with the content proposal). Its `baseline.targetHash` is deliberately **unset**: a references-only group must not pin topic text, otherwise a topic edited between applies 409s at `verifyBaselines` before the stale-binding guard can drop that row's citation honestly. Dependency hashes, additivity, integrity validation and the citation guards are unchanged.

**Flag.** `AI_ASYNC_CITATIONS` default **false**; only literal `true` enables. Off = the exact old path: no callbacks, no events, no second proposal, no frontend state. With the flag on, bounded/edit routes still keep in-pass citations; only the durable fresh-generation fill/segment route defers.

**Frontend (minimal).** After the content proposal reaches `done`, the hook keeps polling the **same job** every 2 s while `citationsPending` is true, for at most 90 polls; it stages the references proposal through the existing `currentProposal` / `pendingByKey` review surface. If the content proposal has already been applied, the references review is staged immediately; otherwise it is held and staged right after the content apply succeeds. The pending/failure states reuse the existing event timeline (`citations_pending`, `citations_ready`, `citations_deferred_failed`), so no new component or redesign. Manual retry is the existing copilot "Add citations" generation (no new endpoint).

## 2. Live receipts (clones only, flag on)

| Metric | L1 | L2 | L3 (stale edit) |
|---|---:|---:|---:|
| Job | `68d18930…` | `464d29b2…` | `bc1a1987…` |
| Content proposal | `prop_4176d361…` | `prop_35c1d864…` | `prop_addba7b1…` |
| References proposal | `prop_a8cdae72…` | `prop_07e810c6…` | `prop_e7875bd8…` |
| Time to content | **45.696 s** | **46.895 s** | 43.305 s |
| Time to references (total) | **120.998 s** | **117.282 s** | 109.742 s |
| References gap | +75.302 s | +70.387 s | +66.437 s |
| `plan/sections/review/assemble` | 13.1/27.4/0.2/3.6 | 10.5/33.7/0.1/1.8 | 10.4/28.1/0.1/3.3 |
| `references` phase | 74.696 s | 70.321 s | 66.485 s |
| Apply content → references | **200 → 200** | **200 → 200** | **200 → 200** (see below) |
| Mapped / cited / complete | 10 / 9 / 9 | 10 / 9 / 9 | 10 / 9 / 9 |
| CARE rows touched | **0** | **0** | **0** |
| Gap reasons | `shortlist_truncated` | `shortlist_truncated` | `shortlist_truncated` |

L1/L2 apply receipts: content `REGENERATE` 4 groups; references `REFINE` 1 group, 10 cell patches, `modifiedCount=10`; both `status:"APPLIED"`, `updatedAt` advanced. The reference group carries 10 bindings; the 9th/10th non-CARE weeks complete, one row shortlist-truncated — parity with §143/§144 (9/10 non-CARE, CARE empty).

**L3 (edit between applies).** After the content apply (200), the saved draft's week-4 `content_area` (the template's topic field) was rewritten through `PATCH fieldKey=learning_plan`, then the references proposal was applied. Result **200**, the edited topic survived byte-for-byte, that row's references cell stayed empty, and the response reported `droppedCitations` for exactly that row (3 withdrawn citation lines). No 409 trap. Two honest intermediate findings are preserved in the artifacts: (a) the first scripted "edit" wrote a non-existent `topic` key instead of `content_area`, so no drift occurred; (b) a catalog-chunk provenance 409 (`A cited passage changed`) fired on the first correct attempt from an unrelated catalogue record, not from the stale binding — replaying the same proposal after removing the references-only baseline pin let the stale-binding guard run first and drop honestly. No new generation was used for the replay.

**Diagnostic before L1 (counts as one of the four runs).** The first L1 attempt persisted a content proposal containing a model-emitted `<p>N/A</p>` reference cell; because the deferred phase had skipped the planner's entry scrub, apply 409'd (`new citations have no current binding`). Fixed by calling the same exported `dropPlaceholderReferenceCells` in the deferred branch; the fix is unit-covered and L1/L2 applies then succeeded.

**Failure path.** No live references-pass failure was induced (4-run cap). Unit-proven: with no planned citation cells `buildReferencesProposal` returns `null`, no second proposal is persisted, and the content proposal stays valid; the service emits `citations_deferred_failed` with an honest retry hint on a planner/provider rejection, and the controller records `citationsError` on the job so the UI stops polling. Manual retry is the existing "Add citations" generation.

**L4 (flag off)** was not re-run live (4-run cap): flag-off behavior is unit-proven byte-inert (`shouldDeferCitations` false, no hooks fired, no new fields in `publicView`) and already has a live single-proposal receipt in §144 L4. Prod and local env both have `AI_ASYNC_CITATIONS` absent.

## 3. Tests

| Suite | Result |
|---|---:|
| `ai-async-citations` (new, 10) | **10/10** |
| Flag off byte-inert / eligibility matrix | pass |
| Content proposal has no bindings / empty references | pass |
| References proposal REFINE/cells, only `references`, topicHash vs proposed rows | pass |
| Two applies in order; stale edit drops honestly, no 409 | pass |
| Failure leaves content valid; no duplicate second proposal | pass |
| jobStore additive fields absent when off | pass |
| Topic-evidence byte-pin, week-gap, refusals, over-match | pass |
| Unified chain, scaled cap, no-reviewable | pass |
| Apply/cascade §120/§121, stale-binding, topic-contract | pass |
| §139/§140 latency, §143 judge concurrency, assisted fill | pass |
| Focused total | **279/279, 0 new failures** |
| `npx eslint` (8 backend files + 3 frontend files) | clean (0 errors) |
| `tsc --noEmit` (frontend) | clean |

Tests run with `CITATION_ASSUME_CONTEXT=false EVIDENCE_ORACLE_ENABLED=false` so the owner's `.env` cannot change fixtures.

## 4. Deploy state

| Check | State |
|---|---|
| Code commit | `5c3ad619fbe617fbfd69d6f4f57a2dd581ee88e3` (one revertible commit) |
| FF pushes | `249ee4cc..5c3ad619` to `fix/concept-match-judge-tier` and `main`; no force |
| Refs after fetch | feature = remote main = parent `main` = `5c3ad619` |
| Parent checkout | FF-merged; pre-existing user modifications/untracked files untouched |
| Prod VPS | auto-deployed `5c3ad619`, `DIRTY=0`, healthz **200** |
| Prod flags | `AI_ASYNC_CITATIONS` 0, `AI_ASSISTED_FILL` 0, oracle 0, assume 1 — unchanged |
| Local `:5000` | PID **939569**, cwd parent `backend/`, fds → `/tmp/opencode/backend-main.log`, healthz **200**; assume true, oracle absent, async flag absent |
| Candidate `:5001` | started with inline `AI_ASYNC_CITATIONS=true`, **stopped**, port free |
| Clones | 4 created, 4 deleted, seed unchanged |

## 5. Exact undo

1. **Code:** `git revert 5c3ad619`, FF-push to `fix/concept-match-judge-tier` + `main`, parent FF-pull, prod auto-deploys; restart local backend from parent `backend/` with `setsid env PORT=5000 node server.js > /tmp/opencode/backend-main.log 2>&1 &` and verify healthz 200. Docs commit can stay.
2. **No-revert kill switch:** leave `AI_ASYNC_CITATIONS` unset (or `=false`) in `:5000` and prod — that alone restores byte-identical single-proposal behavior. Prod is already unset.
3. No judge/criteria/cap/CARE/Week-17/§106/additivity/assume/oracle change is part of this commit.

## 6. Caveats / recommendation

- **Keep `AI_ASYNC_CITATIONS=false`.** Content latency met the 45–60 s target, but the second proposal took another 66–75 s, not ~40 s, because the deferred pass replays the full week-gap/judge chain (66–75 s of the 74.7 s phase). Enabling it doubles total time-to-final-proposal (≈121 s vs ≈117 s already measured for a single fill) while splitting the review into two applies. Revisit only if the references phase can reuse precomputed discovery or be bounded tighter.
- Two applies are required and ordered: content first, references second. Applying references first 409s honestly (its baseline describes the post-content draft).
- A topic edited between applies drops that row's citations honestly (200 + `droppedCitations`), which is the intended trade; a topic changed to a third value still conflicts by design.
- The references review is staged through the single existing proposal surface; it replaces the content review **after** the content apply. Before that, only a toast says references are ready. This is deliberately not a two-card redesign.
- `citationsPending` polling is capped at 90 × 2 s; an unreported backend hang degrades to an honest "use Add citations" message, never a silent loss.
- One live reference proposal contained a catalog chunk whose provenance fingerprint no longer matched; `validateCitationCatalog` 409'd it honestly. This is pre-existing behavior, not introduced by §145.
