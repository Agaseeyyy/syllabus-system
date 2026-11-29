# §144 Phase 2 — assisted citation planner for fill/segment (LP in scope)

**Numbers first.** Assisted fill reached **44.2 s citations / 116.6 s wall** in L1 (vs §143 legacy 62.5–77.2 s citations / 112.7–140.4 s wall) but **57.6 s / 141.9 s** in L2 — provider variance, not a stable win. The legacy per-week sweep is genuinely gone on this route (`Searches: 0 campus, 0 backup` vs L4's `4 / 3`), but coverage fell **9/10 → 8/10** and gap reason changed from `shortlist_truncated` to `no_supported_evidence`. **Recommendation: keep `AI_ASSISTED_FILL=false` (code default) until annotation line-matching is fixed.** Code commit **`6736c25d`** (one revertible commit), FF-pushed to feature + `Agaseeyyy/main`, parent FF-merged, prod auto-deployed (`6736c25d`, `DIRTY=0`, healthz 200). DB `syllabus_catalog_prod_clone_20261103`; `CITATION_ASSUME_CONTEXT=true`, oracle absent; clones only, off-limits drafts untouched, no proposal applied. English. Keys masked; no credential in any artifact.

## 1. Gate change and eligibility contract

| Item | Location |
|---|---|
| Pre-draft eligibility + schema/prompt solicitation | `backend/src/modules/ai/ai.service.js:1692`–`1723` |
| Honest skip event (flag on, ineligible) | `ai.service.js:1705`; helper `assisted-fill.js:76` |
| Final gate / scope restriction / transport check | `ai.service.js:2102`–`2147` (transport gate at `:2114`) |
| Assisted planner call + fallback wrapper | `ai.service.js:2157`–`2170`; helper `assisted-fill.js:107` |
| Eligibility + kill switch definitions | `backend/src/modules/ai/generation/assisted-fill.js:14,26` |
| Derived row scope export (reuse, no behavior change) | `reference-postprocess.js:2106` |

Eligibility (all must hold; same conditions full/auto uses, with `coordinateSchedule` relaxed for `includeKeys`):
1. `AI_ASSISTED_FILL=true` (default **false**);
2. single-call fill/segment route (`mode !== "full"`, not chunked/coordinated, not split-section);
3. a confirmed `learning_plan` loop **in `includeKeys`**, with mapped week/topic/references columns and generated rows — a citation plan/schedule exists;
4. `tools.lookupBook` and `lookupSubject` present;
5. no instructor book selection (`exclusiveBooks` false, no priority ids) — selection ownership stays untouched.

Scope: annotations are resolved only against `buildTopicRequirements` rows filtered by the same `scopedRowIndices` / derived empty-row scope the legacy planner uses. `allowedKeys`, `preserveExistingCitations`, `scopedRowIndices`, `fillMissingSegment`, §112 criteria, §139/§140 rescue caps, §143 week waves, structured output, labels, oracle-off and assume-context are passed **unchanged** via one `baseCitationArgs` object. Non-LP sections are never planned; the planner writes only in-scope LP cells (CARE rows 5 and 11 stayed empty in all runs).

Mechanism: when eligible, the single-call zod schema gains internal `scheduledContentAnnotations`, the prompt gains the catalog-assisted block-draft rules, and each attempt's payload is collected/stripped (`ai.service.js:163`–`205`). Valid payload ⇒ `catalogAssisted:true`, proposal/declared bindings, `annotationTransport:"ok"`, fresh `citationPlans`. No usable payload ⇒ honest `assisted_fill_fallback` and legacy sweep. A planner/provider rejection is caught on a **clone** of the result; the pristine result is re-planned by the legacy path with a fresh judge budget. The run never fails because assistance was unavailable. With the flag off, no branch, event, schema or prompt changes — byte-identical to HEAD (L4).

## 2. Tests

New: `backend/tests/ai-assisted-fill.test.js` — **8/8 pass** (kill switch default off; eligibility true/false matrix; ineligible skip event; scope preservation; annotation transport ok/malformed/absent/not_solicited; provider-rejection fallback with additivity args intact; assisted success without fallback).

Focused existing suites (with `CITATION_ASSUME_CONTEXT=false EVIDENCE_ORACLE_ENABLED=false`): **270/273 pass; 3 failures are pre-existing flag-fixture mismatches**, reproduced byte-identically on clean `5c8db14a` in a detached worktree (`ai-catalog-assisted-generation` "missing reviewer checks…", `ai-catalog-assisted-integration-replay` "coordinated full…" and "bibliography membership…"). Covered: topic-evidence byte-pin, week-gap, refusals, over-match, unified chain, scaled cap, no-reviewable, §139/§140 latency, oracle-off, §143 judge concurrency, §143 JSON repair. `npx eslint` clean on all changed files; `node --check` clean.

## 3. Live receipts (§108 fill shape, clones only)

| Metric | §143 L1 | §143 L2 | **L1 assisted** | **L2 assisted** | **L3 non-LP** | **L4 flag off** |
|---|---:|---:|---:|---:|---:|---:|
| Job / proposal | — | — | `c899a7d7…` / `prop_79271f75…` | `c2a2d668…` / `prop_1d7438a4…` | `c803cd13…` / `prop_681a25fd…` | `75427269…` / `prop_64b6dcba…` |
| Wall (s) | 140.4 | 112.7 | **116.6** | **141.9** | 12.6 | 116.7 |
| plan / sections / citations (s) | 12.4 / 43.6 / 77.2 | 9.5 / 36.7 / 62.5 | 12.2 / 56.7 / **44.2** | 10.1 / 69.3 / **57.6** | 7.1 / 3.0 / 0.0 | 11.8 / 35.8 / 64.5 |
| week-gap (s) | 41.4 | 43.1 | **36.6** | 45.0 (cap) | — | 41.6 |
| judge calls / 32, peak | 7, 2 | 9, 2 | 8, 2 | 9, 2 | — | 16, n/a |
| catalog discovery sweeps | 0 / 0 | 0 / 0 | **0 campus / 0 backup** | **0 / 0** | — | 4 / 3 (legacy) |
| coverage (non-CARE) | 9/10 | 9/10 | **8/10** | **8/10** | 0/0 | 9/10 |
| gap reason | `shortlist_truncated` | `shortlist_truncated` | `no_supported_evidence` | `no_supported_evidence` | — | `shortlist_truncated` |
| assisted events | — | — | `citation_proposals` | `citation_proposals` | none* | none |

\* L3 ran on the pre-event build: non-LP scope short-circuited before any assisted attempt, used the legacy path, completed `done` with no failure. The `assisted_fill_skipped` notice was added afterwards and is unit-covered, not live-re-run (4-run cap).

Per-week mapped citation counts (rows 0–10; row 5 = CARE, absent/untouched; row 11 CARE also empty):

- L1: `0,3,3,3,0,—,2,1,3,1,2`
- L2: `0,1,3,3,0,—,3,1,3,3,2`
- L4 (legacy): `0,1,3,3,1,—,1,1,3,3,2`

All 12 saved rows had empty reference cells before each run; additivity/preservation held for every non-empty cell produced. `citation_plan`: L1/L2 **8 complete, 2 without support, 2 uncovered, 54/59 evidence pairs**; L4 **9 complete, 0 without support, 1 uncovered, 70 pairs**. `citation_proposals` (L1): 60 retained records, **11 of 12 blocks did not account for every canonical line** — the model's annotation text rarely matched the template's HTML canonical lines, so the assisted proposals were mostly empty; the win came from the proposal-first replacement set + week-gap, not from model bindings. Assume-context accepted 6/3/4 sources without the §112 judge in L1/L2/L4 (env flag on in both arms).

**Did citations approach full's 40–55 s?** L1 yes (**44.2 s**), L2 no (**57.6 s**). Wall variance between L1 and L2 is 21.7 % (sections 56.7 vs 69.3 s), comparable to §143's 19.7 % variance. The assisted route removes the legacy sweep (0 discovery calls) but does not reliably recover the full/auto 40–55 s band because week-gap still consumes 36.6–45.0 s of the 45 s rescue budget.

## 4. Deploy state

| Check | State |
|---|---|
| Code commit | `6736c25d` (one revertible commit; docs commit pending) |
| FF pushes | `5c8db14a..6736c25d` to `fix/concept-match-judge-tier` and `Agaseeyyy/main`; no force |
| Refs after `git fetch Agaseeyyy` | feature = remote main = parent `main` = `6736c25d` |
| Parent checkout | FF-merged; pre-existing user modifications/untracked files untouched |
| Prod VPS | auto-deployed `6736c25d`, `DIRTY=0`, healthz **200**; `AI_ASSISTED_FILL` lines **0** |
| Local `:5000` | PID **904180**, cwd parent `backend/`, fds → `/tmp/opencode/backend-main.log`, healthz **200**; assume true, oracle absent, assisted flag absent |
| Candidate `:5001` | PID 899616 started with inline `AI_ASSISTED_FILL=true` (`/proc` verified); **stopped**, port free |
| Clones | 4 created, 4 deleted; seed hash `d22cea1c…` unchanged |

## 5. Exact undo

1. **Code:** `git revert 6736c25d` then push FF to `fix/concept-match-judge-tier` + `main`; parent FF-pull; prod auto-deploys; restart local backend from parent `backend/` with `setsid node server.js > /tmp/opencode/backend-main.log 2>&1 &` and verify healthz 200.
2. **No-revert kill switch:** leave `AI_ASSISTED_FILL` unset (or set `AI_ASSISTED_FILL=false`) in `:5000` and prod `.env`; that alone restores byte-identical legacy behavior.
3. Docs commit can stay. No oracle flag change is part of this phase.

## 6. Caveats / recommendation

- **Keep the default false.** One sample hit 44.2 s citations; the other 57.6 s, with one week of coverage lost and a weaker gap reason. The evidence does not justify flipping the default.
- Root cause of the weak assisted proposal set: canonical-line matching (`lineMatchKey`) rejects most draft annotations (11/12 blocks incomplete). Until the fill prompt/schema emits exact canonical lines, the assisted route is effectively "replacement + week-gap", not the full/auto in-pass binding path.
- The assisted route intentionally suppresses the legacy discovery sweep; when the replacement/week-gap reviewer refuses, the week reports `no_supported_evidence` instead of the legacy `shortlist_truncated`. This is honest but changes gap semantics.
- Week-level waves can overshoot the 45 s rescue cap by one wave (L2: 45.037 s), with the same honest skip event.
- Scope risk: annotations for rows outside `includeKeys` are unmatched by construction, but the model is only prompted for in-scope weeks; the planner's `writableRowIndices` remains the authority.
- L3's skip event was not live-observed (added after the run); its behavior is unit-tested and byte-inert when the flag is off.
