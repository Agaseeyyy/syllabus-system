# §102 follow-up — over-match resolution + empty-instruction segment scope + bounded evidence trims

Date: 2026-11-24 · Feature worktree `4310cb22` (`fix/lp-empty-refs-topk-evidence`) ·
Parent local `main` `7307e020` (the user's 5 unpushed syllabus-import/provider commits — never touched,
never pushed) · DB `syllabus_catalog_prod_clone_20261103` · backend :5000.

Disposable clones only: `ovm_l1..l8_*` (INSERT SELECT from source drafts; source/user drafts `cmwr92abv…`,
`cmwtrd4me…`, `cmwtkdvp8…`, `cmwryejfv…` were never written). **No proposal was applied**; every clone
remains `PROPOSED`-only/unchanged. No `ai_config`, prompt, judge criteria, cap, migration or shared-contract
change. Budget: **8 live runs** (as specified).

---

## FIX A (HIGH) — over-match no longer fails a scoped citation request

### Root cause
`finalizeScopedCitationGroups` (`reference-postprocess.js:1799`) treated any `effectiveMatchedCount !==
expectedSourceCount` as failure. With §102's K=5 + addendum, a plain "add a citation to week 6-7" now
routinely verifies 2–3 sources, so the guard threw `GENERATION_FAILED` (R10/R11, 2/2). The refusal prose
("1 requested but only 2/3 could be matched") was also false.

### Resolution — one code commit, three edits in `reference-postprocess.js`
1. New pure helper `capOverMatchedMapping()` (`:644`): caps `mapping.sources` to the requested count,
   filters `assignments`/`evidence`/`suitableReadings` to the kept sources, recomputes `gaps`/`status`,
   and rehashes the cell. The capped cell uses the **model's original line text** (mapped by catalog
   link id) so the applied payload hashes to `mapping.citationCellHash` — the same contract the exact-match
   path already uses. The planner's humanized rendering stays in `renderedCitations`.
2. Guard at `:1902`: adds an `overMatch` branch before the existing refusal — active only when
   `expectedSourceCount > 0`, `mapping.sources.length > expectedSourceCount`, no override, no web source,
   no instructor selection (`!exclusiveBooks && priorityBooks.length === 0`). It writes the capped cell
   into the plan row / group change / document-operation payload (reusing the existing
   `rewritePartialOperationInstructions` + `stripUnsupportedOperationLines` + `syncOperationReviewMetadata`
   helpers), persists a `group.metadata.overMatchNotice`, and emits an `over_match_notice` event.
3. Under-match (`partialQuestion` / zero-match card / refusal) and exact-match branches are byte-unchanged.

### Deterministic pick rule (justification)
Requested/model-emitted (and retained prior) sources are kept **first**, in the verified pool's existing
rank order (campus-first, then source id, as built by `topic-citation-planner.js:1595`); any unfilled slots
come from the remaining verified pool in that same rank order. Two stable filters, no sort of judgments:
same inputs → same pick. Keeping requested sources first is required so the applied cell never drops
authored content and the operation payload still contains every line it must append; the extras are named
in the note rather than installed.

### Why a metadata note + event, not a question card
The existing `unsupported_selection` card carries `reason: requested_addition_count_unmet` and options
exclude / move_to_additional / include_anyway — all predicated on sources that are **unsupported** or
**instructor-selected**. These extras are verified by the judge; offering "include anyway" would fabricate
a policy exception, and offering "exclude" would imply they were proposed. A bounded
`verified_sources_not_requested` note on the proposal group plus an `over_match_notice` audit event is
honest, non-blocking, persists in the proposal, and lets the instructor accept as-is or ask for more.
It is capped at 8 extras, 200 chars/title, 300 chars/citation.

---

## FIX B (MED) — empty-instruction segment regeneration now gets §102

### Root cause
`planSectionReferenceCitations` set `noSelectionWeekAdd` only when `scopedRowIndices[loop.name]` was
non-empty (`reference-postprocess.js:1040`). An empty-instruction segment regeneration has no named weeks,
so `scopedRowIndices` was `{}` → no week-gap, no §102 evidence, top-3 thin judging. This is the original
user-visible "empty references in LP" symptom on the most common "regenerate this section" flow.

### Resolution
- `ai.service.js:1835`: pass `emptyInstructionSegment: true` only for scoped (`mode !== "full"`) runs with
  an empty instruction, no eligible selected books, and no exclusive selection. Full mode, instructed
  runs and selected-book runs are untouched. (`selectionApplies` is true for *any* LP scope even with zero
  selected books, so it is deliberately not used as the guard — a first draft of this guard was corrected
  after live L4 showed no week-gap.)
- `reference-postprocess.js`: new `deriveEmptyInstructionSegmentRows()` mirrors the full path's bound —
  plan rows whose **saved** references cell was empty, excluding CARE rows — and is used only when no
  explicit named-week scope exists, for learning_plan loops, with no selection. Both `writableRowIndices`
  and `noSelectionWeekAdd` consume the derived scope. Explicit `scopedRowIndices` still wins.
- No cap/judge/policy change: same `WEEK_GAP_MAX_WEEKS=3`, K=5, ≤3/week, §82 scaled cap, §79 Week-17
  retention, CARE exclusion, budget.

---

## FIX C (LOW-MED, included — contained in one pure module)

`evidence-bundle.js`: new pure `boundedText()` trims ToC lines, description windows and the composed
citation at a **word boundary** with a visible `…`; `citationLine()` first drops a URL whole when it would
cross the 240-char cap, so no judge/proposal evidence shows a mid-URL or mid-word cut. Deterministic;
short values unchanged. Zero-relevance defaults, slot selection, judge criteria and evidence determinism
(§76) are unchanged. No `shared/` change → no `shared/dist` rebuild.

---

## Tests / gates (final code)

| Gate | Result |
|---|---|
| New `ai-citation-overmatch-fix` (7 H1 + 3 M2 + 3 M4/M5) | **13/13 pass** |
| `ai-lp-empty-refs-fix` | **10/10 pass** |
| week-gap discovery (`ai-week-gap-discovery`) | **29/29 pass** |
| refusals / multibook (2) / scaled cap / edit-DLO / topic-contract | **165/165 pass** |
| Combined focused run | **217 pass / 0 fail** |
| eslint (4 changed files) | **clean, exit 0** |
| Full backend suite | not run (no shared/contract change; focused-only per task) |

H1 tests cover: over-match → exactly requested count + note + event; repeat determinism; requested-first
pick when a discovery outranks the proposal; document-operation payload trimming + applied-cell hash;
exact-match unchanged; under-match question unchanged; zero-match honest clarification unchanged; shared
mapping invariants (`validateRowMapping`) on every capped mapping.

---

## Live verification (8 runs, clones only, no applies)

| Run | Clone · mode · instruction | jobId / proposalId | Terminal | Result |
|---|---|---|---|---|
| **L1a** | `ovm_l1_ITA315` · segment · "add a citation to week 6-7 in the learning plan" | `edd72ae6535f4cbd8c38809a` / `prop_46fb4b59f5aa9b51fcffddcf` | **done** (35 s) | **OVER-MATCH HIT**: exactly 1 citation (Case Studies, `cmu1poagp0c6lf18kcsys135p`) proposed; `overMatchNotice{requestedCount:1,verifiedCount:2,additionalSources:[Oates 2022 biblionumber=29748]}`; `over_match_notice` event; **no `GENERATION_FAILED`**. (Run with pre-hash-refinement code; only the cell-text source changed afterwards — detection/note/pick unchanged and unit-pinned.) |
| **L1b** | same clone (reset) · same instruction | `5414c18928f4430423661844` / `prop_25109969cc36f9a8ce29ff8e` (45.5 s) | done | Variance: only 1 source verified → exact-match path, no notice (honest). |
| **L2** | `ovm_l2_ITA315` · same instruction | `72e545022c3f25221dba1caa` / `prop_43bc6775e9b893a3a9687fc3` (55.6 s) | done | **Under/zero-match control**: `citation_plan 0 complete, 0 partial, 1 without support`; week-gap 5 replayed / all refused; `clarification` event "1 candidate book could not be supported…"; no notice, no failure. Honest path unchanged. |
| **L3** | `ovm_l3_ITA315` · R10 exact phrasing "Add a reference citation to Weeks 6-7…" | `cfb9019e189f894543ba4e8e` / `prop_d5e90ef0828cf6cd2d6ef7d2` (45.4 s) | done | 1 source verified (Case Studies) → exact path; no over-match. |
| **L4a** | `ovm_l4_IT101` · segment LP, **empty instruction** (first guard draft) | `ef50c7eae143accb915afcf7` / `prop_d6eb8ec7f05005a751718be8` | done | No week-gap (guard bug: `selectionApplies` suppressed the flag). Diagnosed and fixed. |
| **L4b** | same clone · same instruction (final code) | `77fc52830da4372e17c3c98e` / `prop_c489c4e1877893f3cc1fc6bf` (74.2 s) | **done** | **FIX B HIT**: week-gap `attempted 3`, staged/judged `Week 1 5/5`, `Weeks 2-3 5/4 (1 budget)`, `Weeks 4-5 5/5`; 16/32 calls; 39 evidence pairs. Row 0 (Week 1) `0 → 151` citations; CARE rows 6/12 stay 0. |
| **L5** | `ovm_l5_IT4113` · segment LP, empty instruction | `ee8ceb93af7ab97ba1ffe4fb` / `prop_a940b840dc4f231222441def` (85.8 s) | done | Second course: same week-gap behavior (3 weeks, 4/4, 4/4, 5/5 staged/judged), §102 result preserved; no regression. |
| **L6** | `ovm_l6_IT101` · **full/auto**, empty instruction | `e3d8f52df2d0ef50902f156a` / — (104.7 s) | failed (pre-existing) | §102 preserved: `citation_plan 11 complete, 0 uncovered`, week-gap 1 week / 5 replayed, 15/32 calls. Job then fails at the **known** `additional-reference selection exceeds the book limits` bibliography-cap defect (same as implementer L3) — unrelated to this change. Session rotated mid-poll; job polled to terminal after refresh. |

**Not run (budget):** L7 selected-book sanity, L8 spare. Selected-book paths are statically unchanged
(over-match branch and derived scope are both gated off by `exclusiveBooks`/`priorityBooks`), and the
existing multibook/refusal suites pass.

### Verbatim over-match note/event (L1a)
```
over_match_notice | Weeks 6-7 (row 4): 2 catalog sources were verified for 1 requested citation. Exactly 1 is proposed (deterministic, requested-first rank pick); 1 additional verified source was not added: Researching information systems and computing. The proposal can be accepted as-is; ask for more if wanted.
```
Proposal metadata (L1a):
```json
{"kind":"verified_sources_not_requested","rowIndex":3,"requestedCount":1,"verifiedCount":2,
 "proposedSourceIds":["cmu1poagp0c6lf18kcsys135p"],
 "additionalSources":[{"bookId":"cmu1l8hb902zuf18kkqey5d7g","title":"Researching information systems and computing",
 "citation":"Oates, Briony J. 2022. Researching information systems and computing. SAGE. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29748."}]}
```

### L4b per-row before → after (`cited` = non-empty references cell)
```
before: [0:0, 1:501, 2:335, 3:0, 4:486, 5:192, 6:0(CARE), 7:149, 8:293, 9:462, 10:0, 11:131, 12:0(CARE)]
after:  [0:151,1:451, 2:0,   3:0, 4:151, 5:151, 6:0(CARE), 7:151, 8:151, 9:151, 10:0, 11:150, 12:0(CARE)]
```
Week 1 was filled by the replay. Rows 3 and 10 stayed empty: `search_truncated` / `WEEK_GAP_MAX_WEEKS=3`
(the replay spent its three weeks on the first empty weeks of the regenerated plan); CARE rows untouched.
The shortening of already-populated rows 1/2/4/8/9 is pre-existing model regeneration behavior — it is
present in L4a (before the flag) too, so it is not caused by FIX B.

### Judge events (verbatim, L4b, one supported + refusals)
```
Week 1 staged 5 / judged 5: "Researching information systems and computing" → supported (semantic_judgment);
  "International handbook of engineering education research" → "The handbook covers engineering education research topics (ethics, diversity, methods) but does not teach the purpose/products of research in computing… Adjacent field only."
  "Introduction to computing" → "The excerpt defines computing and lists programming/data-structure contents; it does not teach course orientation, research purpose/phases, or researcher ethics…"
  "Cloud Computing Technology" → "The excerpt describes a cloud computing textbook and Huawei products…"
  "Introduction to Computers and Programming using Python…" → "…teaches basic programming skills, not course orientation…"
L2 zero-match: "1 candidate book could not be supported by the evidence review and is carried as a question on the proposal."
```
All artifacts (`*-payload.json`, `*-job.json`, `*-summary.json`, `*-before-rows.json`, poll logs) are in
this directory; harness `live-run.cjs` and clone DDL `/tmp/opencode/citation-overmatch-fix/create-clones.sql`.

---

## Deploy convergence / rollback / caveats — see `DEPLOY-VERIFY.md`

(Populated after the push + parent merge + backend restart.)

## Caveats (carried from §102 §7, untested here)
- Apply-path (§29) receipts/persistence of a §102 proposal remain unproven live; no apply landed (by design).
- Review/revision auto-run, topic/SDG-only generation, chunked full on a third course, and bibliography/SAR-only
  multi-section ops were not re-run in this round.
- The "every week" no-diff defect (§102 M1) and selected-book judge variance (§102 M3) are unchanged.
- Judge variance at temperature 0 is real: L1a/L1b/L2/L3 differed only in how many sources verified; every
  installed citation is a verified catalog record, never fabricated.
