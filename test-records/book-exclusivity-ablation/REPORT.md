# §149 — Causal ablation: which layer introduces non-selected citations in full/auto exclusive runs

Date 2026-11-27. Base/HEAD `d19b5181` (docs-only §148). **No production code changed.** 3 live clone runs (A/B/C); instrumented patch lived only in git worktree `/tmp/opencode/book-ablation/wt`, now deleted. Parent backend `:5000` PID 8973 never used for writes; clone backend `:5001` stopped; 4 DB clones deleted; source draft `cmwyup06w0002x9senft5wi4n` hash `857b905f…6a0f1` unchanged; no proposal applied; keys masked.

## 1. Controls

- `git fetch Agaseeyyy`: 0/0; `fix/concept-match-judge-tier` = `Agaseeyyy/main` = parent `main` = `d19b5181`.
- Each run reused the exact R1 full/auto request from §148: `mode:"full"`, `auto:true`, `withBookLookup:true`, `exclusiveBooks:true`, `selectedBookIds` = the same 4 ids (HTML 2023 `cmuvx29is090ypy8kdjd11e3u`; Beginning Git and GitHub 2024 `cmv475i8a03k21h8kq8xtl6cm`; JavaScript 2021 `cmu7buf1s02cc7q8k8pdo6472`; JavaScript for Web Developers 2023 `cmtt1clbe00o94k8kmizzjohh`); `instruction:""`.
- Backend receipt at request parse: `mode full, auto true, exclusiveBooks true, 4 selected ids, selectionApplies true, withBookLookup true` in all 3 runs (stage `REQ`).
- Stage tags in clone only: `S1` raw generated LP/reference sections before `planSectionReferenceCitations`; `S2` supported pool after main discovery/planner, before rescue; `S3POOL`/`S3` week-gap pool and post-replay supported set; `S4POOL`/`S4` relaxed pool and post-relaxed supported set; `S5`/`S5GUARD` what `persistFreshGenerationProposal` receives. Counts below are **distinct book identities**, not judge pairs.

## 2. Run matrix

| Run | Patch | Clone / job / proposal | Evidence lines (selected / non-selected) | Result |
|---|---|---|---|---|
| R1 (§148 baseline) | none | `a01d982a6850ec8a793a0c72` / `prop_d333dd953577472e40953b79` | 11 / 3 selected + **8 non-selected** | 9 groups, done |
| A | stage logging only | `cmwyx3lc3000086se4n9ixfig` / `e466db2503fc179ba8d98bcc` / `prop_759cccbb9c9bb2b9476a898f` | 9 / 3 selected + **6 non-selected** | 9 groups, done |
| B | rescue disabled for exclusive (`weekGapApplicable=false`) | `cmwyx3ldl000186secchwc46e` / `da8b0a77714fb85dbe050ab4` / `prop_710ae9b11ee7f323a927bc06` | 3 / 3 selected + **0 non-selected** | 9 groups, done |
| C | rescue on + exclusive data passed to boundary probe (reject OFF) | `cmwyx3leq000286sebm11xxuo` / `4f803a14cb85b4c64e8f1cc0` / `prop_523ccbf9fafa68c6608302bb` | 10 / 4 selected + **6 non-selected** | 9 groups, done |

All non-selected citations landed in `suggested_additional_references`; LP cells cited only selected books (`referenceReview` non-selected = 0 in A/B/C). A's 6 vs R1's 8 is live-model variance (delta 2, below the >2 repeat threshold); no run produced zero non-selected with rescue on.

## 3. Stage-by-stage attribution (distinct books: selected / non-selected)

| Stage | A (rescue on) | B (rescue off) | C (rescue on + probe) |
|---|---|---|---|
| S1 raw model output | 0 / 0 — reference section empty, all LP reference cells empty | 0 / 0 | 0 / 0 |
| S2 main planner, pre-rescue | 3 / 0 (`catalogAssisted:true`, `weekGapApplicable:true`, rescue enabled) | 3 / 0 (`weekGapApplicable:false`, rescue disabled) | 4 / 0 (`weekGapApplicable:true`) |
| S3 week-gap pool | 3 discovery weeks, **62 candidates, 62 non-selected, 0 selected** | no pool (rescue off) | 3 weeks, **62 candidates, 62 non-selected, 0 selected** |
| S3 post-replay | 3 / **7 new non-selected** (15 candidates staged) | none | 4 / **6 new non-selected** (15 staged) |
| S4 relaxed pool | none (pass did not run) | none | 2 weeks, **255 candidates, 255 non-selected, 0 selected** |
| S4 post-relaxed | none | none | 4 / **+1 new non-selected** |
| S5 boundary receives | 22 reference lines; `exclusiveBooks:null`, `selectedIds:null` | 6 lines; no exclusive data | 25 lines; `exclusiveBooks:true`, 4 ids |
| Final proposal | 6 non-selected persisted | 0 non-selected | 6 non-selected persisted |

**First introduction.** In A and C every selected book first appears at S2 (main pool). **Every non-selected book first appears at S3 (week-gap); in C one more appears at S4 (relaxed).** S1 is empty and S2 is clean in all three runs.

- A, first introduced at S3 (7): `cmtsgcr3r000dcz8kl1tk9ccm` Professionals and careers in computer science and technology; `cmu1n9c9007dof18kerh8ef83` The architecture of computer hardware, systems software, & networking; `cmw8vnvxs04ueiwser9g2ev34` Computer architecture and organization; `cmu1lllyq03q0f18kq2a8pai2` Operating system concepts; `cmtsgcrey0020cz8kmw9nt8a1` C programming; `cmu1negr207nlf18kzpcfk0ua` Principles of computer science; `cmu1noivn08a5f18k26nkho3l` Computer systems and networking technology. Six of these were persisted (all but `cmu1noivn…`, dropped by the additional-reference selection limits).
- C, first introduced at S3 (6): `cmu1noivn08a5f18k26nkho3l` Computer systems and networking technology; `cmtsgcrey0020cz8kmw9nt8a1` C programming; `cmu1negr207nlf18kzpcfk0ua` Principles of computer science; `cmw8g5w5z00wjjmseoq01l0tu` Computer fundamentals; `cmtj8llq300bc5v8kvzsut52z` Computer fundamentals; `cmu1lllyq03q0f18kq2a8pai2` Operating system concepts. At S4: `cmu1ksvix024of18kvry53fcn` Data center management. Six persisted (all but `cmu1noivn…`).
- B: only the 3/4 selected books ever enter the pool; proposal carries 0 non-selected lines.

The rescue pools at `topic-citation-planner.js:1371` (week-gap) and `:1606` (relaxed) filter by source tags, policy and identity but **not** by `priorityBookIds` — hence 62/62 and 255/255 candidates non-selected under `exclusiveBooks:true`. `weekGapApplicable` is true because `reference-postprocess.js:1150` passes `exclusiveBooks` but never passes `selectedBooks`, so `catalogAssisted && !options.selectedBooks` at `:1247` stays true.

## 4. Rescue ablation (causal contribution)

A → B changes **one** condition: `weekGapApplicable=false` for exclusive runs. S1 stays empty, S2 stays clean, but non-selected identities drop **6 → 0** and S3/S4 pools vanish. Therefore week-gap rescue is a **necessary** condition for the observed leak, and S4 relaxed is an additional (run-dependent) contributor: it added 1 more non-selected identity in C and did not run in A. Main catalog discovery/planner and the raw model are **not** contributors on this scenario.

## 5. Fresh-output boundary probe

With rescue restored, C passed `exclusiveBooks:true` and the 4 selected ids into `persistFreshGenerationProposal` (production call at `ai.service.js:1827` passes neither). The probe saw 25 new reference-bearing lines (9 `suggested_additional_references`, 16 LP rows) and flagged **14 new non-selected lines** (`wouldReject:true`), including `cmtj8llq300bc5v8kvzsut52z`, `cmtsgcrey0020cz8kmw9nt8a1`, `cmu1ksvix024of18kvry53fcn`, `cmu1lllyq03q0f18kq2a8pai2`, `cmw8g5w5z00wjjmseoq01l0tu`, `cmu1negr207nlf18kzpcfk0ua`. Reject was left OFF, so the job still reached `done` with 6 non-selected persisted — exactly the production behaviour. The boundary **would have caught** the lines but **currently does not**, because it receives no exclusivity/selection data and runs no check. This is a persistence choke point, not the introducer: all flagged lines were already selected upstream by rescue.

## 6. Verdict

**Earlier root-cause statement (§148 RC1) confirmed and sharpened.** Confirmed: (i) `exclusiveBooks:true` reaches the engines; (ii) rescue is enabled on the exclusive full/auto path because `selectedBooks` is never handed to the planner; (iii) rescue pools omit the exclusivity predicate; (iv) the fresh-generation output boundary is unguarded. Sharpened by ablation: the model (S1) and the main discovery/planner (S2) are clean — 0 non-selected in every run — so **all** non-selected citations are introduced by rescue (S3 necessary; S4 additional when it runs), and the only role of the unguarded boundary is to let them reach `suggested_additional_references` unchecked. Multiple layers contribute but are not interchangeable: rescue is the necessary introducer; the missing boundary guard is a necessary backstop failure, not a source.

## 7. Fix targets (not implemented)

1. **Rescue filter + `selectedBooks` pass — introduction fix (necessary).** Gate `weekGapApplicable` off for `exclusiveBooks`, add `(!exclusiveBooks || priorityBookIds.has(id))` to both rescue pools (`topic-citation-planner.js:1371/1606`), and pass `selectedBooks` from `reference-postprocess.js:1150`. B proves this alone removes the observed leak.
2. **Fresh-output exclusive guard — fail-closed backstop (would have caught).** At `persistFreshGenerationProposal` (or the full/auto call site `ai.service.js:1827`), pass `exclusiveBooks`/selected ids and reject new non-selected reference lines with a 422 that names the line. C proves the boundary can identify all 14 new lines today. Keep prior/restyle lines exempt via the canonical registry to avoid false 422s.
3. **Both.** Fix 1 stops introduction; fix 2 prevents persistence if any future pool regresses. The ablation justifies both, with distinct roles.

## 8. Remaining unproven

- User's actual UI POST body / `sam-exclusive-books` sessionStorage value at 10:48 (no client capture); not needed to explain R1.
- Exact generated row/field behind the user's empty-core-cell 422 (failed row is not persisted; §148 RC3 mechanism proven offline only).
- Whether a different instruction class changes the S3/S4 mix (S4 ran in C, not in A — budget/eligibility dependent).
- Production/VPS deployment state beyond parent `main` convergence.
- The exact 422 response field name a shipped boundary guard should use (probe used a local message only).

## 9. Cleanup receipt

`git worktree remove --force` removed the instrumented worktree; main-repo `backend/src` has no ablation strings and no diagnostic diff (only pre-existing `frontend/next.config.ts` and two pre-existing log-file modifications remain, untouched). `:5001` stopped; 4 clones `cmwyx3lc3000086se4n9ixfig`, `cmwyx3ldl000186secchwc46e`, `cmwyx3leq000286sebm11xxuo`, `cmwyx3lfq000386sek1nz9l20` deleted; source draft contents hash and `updatedAt` unchanged. Artifacts: `run-A/B/C-*.json`, `stages-A/B/C.json`, `backend-A/B/C.log`, `clones.json`, `cleanup-receipt.json` under `/tmp/opencode/book-ablation` (removed with the temp tree after this report).
