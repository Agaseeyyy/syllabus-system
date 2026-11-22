# Finalizer fix A — catalog-ID matching (handoff §83)

Repo HEAD at start `8eaa7f6c`. Clone fixture `cmwr92abv00017useulr8rafz`, DB
`syllabus_catalog_prod_clone_20261103`, backend :5000 / frontend :3000.
No applies; source draft read-only; no `ai_config`, template, migration or
history rewrite. Local backend was restarted once (21:52) so the live server
loaded the fixed module before any generation run.

## 1. Diff (2 source/test files)

| File | Change |
|---|---|
| `backend/src/modules/ai/generation/reference-postprocess.js` | `stripUnsupportedOperationLines` now imports `extractCatalogLinkId`; builds `supportedIdCounts` from `supportedCitations` and an eligible `supportedIds` set containing only IDs carried by **exactly one** supported citation. The per-line filter keeps a payload line when (a) it is byte-exact supported, or (b) its catalog ID is eligible and not already seen in that payload. Kept lines are written back **verbatim**. Added a per-payload `seenIds` set so two lines with one catalog ID cannot both be appended. |
| `backend/tests/ai-citation-selection-refusals.test.js` | +5 tests using the verbatim L1-r3 strings: raw and `<em>`-wrapped Case Studies kept by ID; different-biblionumber look-alike dropped; duplicate supported IDs ambiguous (no fuzzy keep) while byte-exact still works; repeated payload ID keeps only the first line; empty supported set still empties; link-less line still needs byte-exact match. |

No change to `mapping.renderedCitations`, the humanizer, `topic-citation-state.js`,
the zero-match call site, or any other path.

### Match rule (exact, defined)

1. For each supported citation, `extractCatalogLinkId` yields `b:<n>` / `d:<doi>`.
   An ID is **eligible only if it appears exactly once** among supported citations.
2. A payload line is kept when it is byte-exact in `supportedCitations` (previous behavior),
   **or** when its catalog ID is eligible.
3. A kept line is kept **verbatim** — never replaced by the humanized planner form —
   so `mapping.renderedCell` / `citationCellHash` stay consistent.
4. A line with no catalog ID can only survive the byte-exact match.
5. Within one payload, the first line carrying a given ID wins; repeats are dropped
   (the engine APPENDS, so duplicates would break the binding hash).
6. Duplicate/ambiguous supported IDs disable ID matching for that ID entirely;
   they never cause a fuzzy keep. An empty supported set yields an empty ID set,
   so the zero-match branch (`:1788`, now shifted by the added comments) still
   empties every payload exactly as before.

## 2. Tests / gates

| Gate | Result |
|---|---|
| Focused `ai-citation-selection-refusals.test.js` | **46/46** pass |
| Focused 14-suite run (citation/selection/operation/reference/scaled-cap/multibook) | **274 tests, 273 pass, 1 fail** — the single failure is verbatim baseline `full generation starts references after plan without waiting for assessment; exhausted errors are not repeated`; `comm -23` NEW = **0** (`focused-new-failures.txt`) |
| FULL backend `npm test` | **1862 tests, 1817 pass, 38 fail, 7 skipped** (baseline 1857/1812/38/7 + 5 new tests). Failure-name diff vs `test-records/retest-r12/final2-failures.txt`: **NEW 0, MISSING 0** (`full-new-failures.txt`, `full-failures.txt`) |
| Backend eslint on both changed files | **clean, exit 0** (`eslint-changed.log`) |

## 3. Live verification (clone only, ≤5 generation runs used)

All runs used the exact instruction `add reference citation for week 6-7 in the
learning plan.`; segment runs used `includeKeys: ["learning_plan"]` and
`exclusiveBooks: true`. No proposal was applied; `draft-before.json` and
`draft-after.json` are byte-identical (`updatedAt` unchanged
`2026-11-22T03:00:54.859Z`, `contents` identical, Week 6–7 `references` empty).

| Run | Job | Proposal | Terminal | Ops | Cited IDs | Clarification `bookIds` | `total_limit_exceeded` |
|---|---|---|---|---|---|---|---|
| L1 r1 (Oates + Case Studies + Reqs) | `49af1eb269ce9692eb992357` | `prop_c3df14771821325402b442af` | `done` | 0 | — | `[cmu1poagp0c6lf18kcsys135p]` (Case Studies) | absent |
| L1 r2 (same inputs) | `3bb6d35ad8d1a8bd0a066b04` | `prop_49a1433719e0337447da21b3` | `done` | 0 | — | `[cmu1poagp0c6lf18kcsys135p]` | absent |
| L2 (Oates + Case Studies) | `ef0f8e7d2bfd1026eafd4613` | `prop_46db9e8c9193fd82bff846c6` | `done` | **1** | `b:11734` | `[]` | absent |
| L3 (Case Studies only) | `cb4569db9be496e5dadd5a45` | `prop_085a233e2b0523e27d8e4042` | `done` | **1** | `b:11734` | `[]` | absent |
| L4 (full/auto, no books) | `148257ef530b45403a2a0f7a` | `prop_e4b6b3c721c6068f61515857` | `done` | **1** | `b:11734` | `[]` | absent |

### Week 6–7 row diff (row index 3, `_rowId` `98946f62-…`, `time_frame` "Weeks 6-7")

- Before (source draft): `references = ""`.
- L2 / L3 proposed cell:
  `Russ-Eft, Darlene F, Sleezer, Catherine M. 2020. <em>Case studies in needs assessment</em>. SAGE. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11734.`
  with payload verbatim raw line (no `<em>`), one credited source `b:11734`, and
  `renderedCitations[0] = "Russ-Eft et al. 2020. … biblionumber=11734."` — the exact
  humanized/raw pair from the diagnosed root cause.
- L4 proposed cell (full/auto renders APA-style):
  `Russ-Eft, D. F., &amp; Sleezer, C. M. (2020). <em>Case studies in needs assessment</em>. SAGE. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11734`
  — still resolves to `b:11734`.
- L1 r1/r2: no mapping and no proposed cell; unchanged.
- After apply: **N/A — no apply performed**. "1 citation committed" above means the
  proposal carries one authorized document operation whose payload would insert the
  verified citation into that row on acceptance.

### Live-artifact replay of the fix

`live-artifact-replay.json` feeds L2's **real live** humanized `renderedCitations`
and raw payload line into `stripUnsupportedOperationLines`: the raw line is kept
byte-identically (`keptVerbatim: true`), and a b:11735 look-alike mixed into the
same payload is dropped (`lookalikeDropped: true`). This is an in-process replay of
the fixed function on live data, not a sixth generation run.

### Honest caveats

- **L1 did not reproduce the §82 scenario.** Both runs took a different,
  pre-existing path: the model's repair step asserted the cell already cited Oates
  and Case Studies and attempted to add **Requirements Engineering** only; the
  evidence gate then matched 0/1 for that row (`evidence_gate`: "1 citation was
  requested but only 0 could be matched…"), which is the intentional **zero-match
  branch**. Fix A deliberately keeps that branch empty (requirement 5), so it
  cannot turn this into an operation. The clarification named Case Studies as
  unsupported. This is judge/model nondeterminism, not a regression from the fix;
  the §82 L1-r3 artifact had 3 requested / 1 supported (Case Studies).
- **L2 did not produce the Oates clarification** in this run — the model proposed
  only Case Studies, so there was no unsupported book to question. The expected
  citation result (1 op, `b:11734`) and absence of the cap blocker held.
- L2/L3/L4 are full-match paths, which never call `stripUnsupportedOperationLines`;
  they are regression evidence for the surrounding chain. The fix itself is
  exercised by the 5 new unit tests and the live-artifact replay above.
- The 5-run budget was fully used (L1 ×2, L2, L3, L4); no further generation runs
  were made.

## 4. Deploy + git invariant

Code/tests commit `37c39173`; records/handoff commit `6c368b13`. Parent local
`main` was fast-forwarded before push; pushes were
`8eaa7f6c..6c368b13 main -> main` and
`8eaa7f6c..6c368b13 feature/user-book-selection -> feature/user-book-selection`.
At deploy verification, feature worktree = parent local `main` =
`Agaseeyyy/main` = `Agaseeyyy/feature/user-book-selection` = VPS HEAD =
`6c368b13266d147c58e9ed6c7dcdb925ea71f853`. VPS branch `main`, clean tracked
tree; pm2 `syllabus-system` id 3 ONLINE (↺ 67),
`/api/v1/book-lookup/healthz` 200, frontend 200. No `ai_config`, no migrations,
no apply, no history rewrite, no force push. Automatic CI/CD deployed on push
to `Agaseeyyy/main`. Verbatim evidence:
`test-records/finalizer-id-fix/DEPLOY-VERIFY.md`. The final docs-only artifact
commit is a strict fast-forward on the same line; its automatic deploy leaves all
five refs converged there.
