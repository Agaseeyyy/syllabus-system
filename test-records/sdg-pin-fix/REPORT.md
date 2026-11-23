# SDG-only topic text pin + equivalence guard — code, tests, clone live proof, deploy (§87)

Base HEAD `de4656c6` (latest at start). Artifacts: `test-records/sdg-pin-fix/`.
Clone `cmws3nac900033wse4p5q2yqk`, DB `syllabus_catalog_prod_clone_20261103`,
backend :5000 / frontend :3000. Source draft `cmwryejfv000190sew6arcwh3`
md5 of `{contents, updatedAt, standardsRevision, status}` unchanged on every run
(`eb32b0cc0a16f2daebb579f590027958`); no apply was made to any draft. No
`ai_config`, migration, DB/config change, history rewrite or force push.

## 0. Verified starting point (not re-derived)

`test-records/sdg-paraphrases/REPORT.md` established: planner 26/26 correct;
the only brittleness is the value step echoing `currentText` with a dropped
space at `</p>` block boundaries, which defeats the exact-string equivalence
guard in `operation-text.js` and makes `setTextKeepingWrappers` fuse topic
spans. IDs were always correct. Fixes below are limited to that value/execute
boundary; planner lexicon, SDG value ID-selection rules and footer rendering
were not touched.

## 1. Fixes and decision rationale

### Fix 1 — pin topic text server-side (`operation-run.js`)

`runOperationUpdate` already computes `isTopicSdgTarget` and the canonical
`currentText = visibleText(render(target.node ?? target.root))` per task
(from `244f9e23`). The task object now carries `currentText` (the prompt still
receives the identical string — no prompt change). Immediately after the value
call is parsed and before any catalog normalization / apply, a value is pinned
when **all** of:

- `task.isTopicSdgTarget === true` and `task.currentText` is a string;
- the value is an object carrying an `sdgIds` array (the SDG value task);
- it has no marks (marked values need their exact model text for anchoring);
- `normalizedVisibleText(value.text) === normalizedVisibleText(currentText)`
  — i.e. the echo differs only by whitespace.

Then `value.text = currentText`, so the stored proposal is byte-identical to
the cell and the executor's rewrite is never attempted for this class.

**Decision — why the equivalence fallback and not an unconditional pin.**
The plan carries the "keep text / change only sdgIds" promise only as
model-generated prose (`operation.instruction`); there is no structured
`sdgOnly` flag in the authorization. Parsing that prose would be a new brittle
lexicon, which the task forbids. The spec's preferred alternative was
therefore used: pin only when the model's text is normalization-equivalent to
`currentText`. This is deterministic, generic (no SDG-specific vocabulary), and
provably cannot suppress a genuine reword: a reword changes a non-whitespace
character, so the compact forms differ and the model's text is kept.

**Decision — why the schema was not narrowed to `{sdgIds}`.** A reword+SDG
combined request is a legitimate task on the same `isTopicSdgTarget` class.
A `{sdgIds}`-only schema would discard its replacement text and break that
case. Behavior over schema churn: `ReplacementTextSchema` still accepts
plain strings, `{text, marks}` and `{text, sdgIds}`.

### Fix 2 — harden the equivalence guard (`operation-text.js`)

Added `normalizedVisibleText(value) = visibleText(value).replace(/\s+/g, "")`.
In the whole-cell `replace_text` branch the original verbatim check
(`visibleText(render(node)) === visibleText(replacement)`) is kept as the fast
path. A fallback now skips the rewrite when
`!hasMarks && normalizedVisibleText(currentVisible) === normalizedVisibleText(proposedVisible)`.

Only whitespace is ignored, so a genuine reword, insertion or deletion still
changes the compact form and rewrites. The fallback is gated off when marks
exist, so a formatting-only change keeps its established strip-then-remark
behavior and mark anchors are never invalidated. `insert_text`, APPEND and all
other operation kinds never enter this branch.

### Diff

```
backend/src/modules/ai/generation/operation-run.js   | 31 +++++++++++++++++---
backend/src/modules/ai/generation/operation-text.js  | 23 +++++++++++++++-
backend/tests/ai-sdg-text-pin.test.js                | 189 ++++++++++++++++++++
3 files changed, 237 insertions(+), 6 deletions(-)
```

## 2. Tests / gates

- New `backend/tests/ai-sdg-text-pin.test.js`: **14/14 pass**. Covers exact
  echo → 0 rewrites; dropped `</p>` echo → 0 rewrites; genuine reword → rewrite;
  genuinely different text → rewrite; reword+SDG combined → text and IDs both
  updated; clear-SDG; `insert_text`/APPEND unaffected; marked (formatting-only)
  replacements unaffected; value-step pin on exact/dropped/genuine text;
  clear-SDG through `runOperationUpdate`; schema backward compatibility.
- Focused suites (new file + `ai-sdg-pipeline-fix`, `ai-document-operations`,
  `ai-text-insertion`, `topic-sdgs`, `sdg-creation`, `sdg-semantic-mapping`,
  `ai-operation-references`, `ai-richtext-edit`, `ai-single-call-sdg-retry`,
  `ai-sdg-retry`): **144/144 pass, 0 failures**; failure-name diff vs
  `test-records/retest-r12/final2-failures.txt` = **zero new**.
- FULL backend `npm test`: 38 failures = the same 38 names as the baseline,
  **zero new / zero missing** (`full-failures.txt`, `full-backend.log`).
- Backend eslint on all three changed files: exit 0 (`eslint-changed.log`).
- No frontend or shared-schema change; tsc/vitest not applicable.

## 3. Paraphrase harness re-run (real planner + value model on the clone)

2 reps each, `temperature: 0`, real `ai_config` row, same frozen clone
structure, no persistence. Raw model calls are in
`artifacts/paraphrase-rerun/artifacts/`; derived matrices in
`analysis-all.json` / `analysis-echo.json`.

| Case | Instruction | sdgIds (both reps) | Value echoes pinned | Cells rewritten | Text changed | Result |
|---|---|---|---|---|---|---|
| 1 | add topic sdgs … do not change already existing topics there | SDG4/9/11 (10/10, 10/10) | 0 + 6 | 0/10, 0/10 | no | PASS |
| 2 | add SDG tags … keep the topics unchanged | SDG4/9/11 (8/8, 10/10) | 6 + 6 | 0/10, 0/10 | no | PASS |
| 4 | assign sustainability goals … preserve all existing text | SDG4/9/11 (8/8, 8/8) | 0 + 6 | 0/10, 0/10 | no | PASS |
| 9 | add SDG4, SDG9, SDG11 to the content area topics | SDG4/9/11 (8/8, 8/8) | 0 + 1 | 0/10, 0/10 | no | PASS |
| 13 | reword the Week 3 topic to Digital Logic (non-SDG control) | none | 0 | 1/10, 1/10 | **yes** | PASS* |

`*` case 13 is the control: it must rewrite text and carry no `sdgIds`.

**Key evidence the fix was exercised, not merely lucky:** in 5 of the 8
SDG-only reps the model emitted the dropped-boundary-space text (`"Course
OrientationCapstone Project 2 …"`) for 6 / 6 / 6 / 6 / 1 cells. Before the fix
those were exactly the cells that got rewritten (the old report measured 6/10
and 6/8). After the fix every one was pinned to `currentText` and every cell
came back byte-identical. The two exact-echo reps and case 9 r1 were no-op
pins. All `sdgIds` remained `["SDG4","SDG9","SDG11"]` on the instructional rows;
the CARE WEEK empty-topic rows correctly keep `[]`.

The earlier `402 Payment Required` did **not** recur: all 10 reps completed.

## 4. Live verification (clone only, 6 submissions, no applies)

Backend was restarted on the fixed code before the runs. Exact job/proposal
IDs, payloads, polls, terminal JSON, per-cell byte comparisons and source md5
checks are in `L1…L6-{job,proposal,summary,payload,submit}.json` and
`L*-draft-before.json` / `L*-poll.log`.

| Run | Instruction (mode) | Job / proposal | Terminal | Result |
|---|---|---|---|---|
| L1 | `add topic sdgs for the content area, do not change already existing topics there` (full/auto) | `dca4233ce9961dddd932aebc` / `prop_61f093d5ff88d13fc9b832da` | `done` | 8× `replace_text`; `_sdgIds` `[]`→`["SDG4","SDG9","SDG11"]` on 8 instructional rows; **0 cells rewritten**; 0 linked cards |
| L2 | `add SDG tags to the content area only, keep the topics unchanged` (full/auto) | `dad5e63c59e6aee46afc13f1` / `prop_4c2f95e09fe9e12c715f1b0f` | `done` | 8× `replace_text`; same IDs; **0 cells rewritten**; 0 linked cards |
| L3 | `assign sustainability goals to the content area, preserve all existing text` (full/auto) | `15705d5f7fcc13b0f9c83143` / `prop_08bfb38fd204c72a8a713daf` | `done` | 8× `replace_text`; same IDs; **0 cells rewritten**; 0 linked cards |
| L4 | `reword the Week 3 topic to Digital Logic` (segment `learning_plan`) | `c78785da410feb0f741bcb36` / — | `failed` | `GENERATION_FAILED`: "different subject than Capstone Project 2" — pre-existing subject-alignment gate; no proposal, no writes |
| L5 | reword Week 3 + add SDG4 (segment `learning_plan`) | `1eef6520e1ad893737077869` / — | `failed` | `CONSTRAINT_VIOLATION`: "no Week 3 row; Weeks 2-4 are a single combined block" — honest week-binding refusal; no proposal, no writes |
| L6 | `Add a short note to the Week 6-7 learning plan topic, keeping all references unchanged.` (segment `learning_plan`) | `140f009d10e3cb8116b40b3d` / `prop_aee8861a511ecc8718ea9531` | `done` | 1× `insert_text`; row 2 note added; **references byte-identical on all 10 rows**, time frames and `_sdgIds` unchanged; 0 linked cards |

Byte-level cell diffs (locally applied from each stored proposal, no
persistence): L1–L3 `appliedRows` report `content_area_byteIdentical: true` for
all 10 rows and `sdgIds_after` populated on the 8 instructional rows (the two
`CARE WEEK` rows stay `[]`). L6 reports exactly one content-area change
(row 2, the requested note), with `references_byteIdentical: true`,
`time_frame_byteIdentical: true` and unchanged `_sdgIds` on every row.

L4/L5 did not reach the value step because of independent, pre-existing
guards in the full live pipeline (off-subject topic and a non-existent Week 3
row). They are not regressions from this change. The intended behaviors are
covered by unit tests (genuine reword rewrites; reword+SDG updates text and
IDs) and by paraphrase case 13 on the real modules (1 cell rewritten, no
`sdgIds`, both reps). The 6-run live cap was respected; no extra submissions
were made.

## 5. Provider status

Health probe at start: model `deepseek-v4-1-flash-1017` @
`https://api.mistral.ai/v1` (SDK `openai.chat`), schema-constrained ping
returned `{"status":"ok"}` in ~0.8 s. No `402` during any harness or live run;
all 10 paraphrase reps and all 6 live submissions completed. `ai_config`
untouched.

## 6. Deploy + git invariant

Code/tests commit `9f9be19536299a62d9b3d1cb517e56b6c4138331`
(rollback = `git revert 9f9be195`); records/handoff commit is the final
docs-only fast-forward. Parent local `main` was fast-forwarded before push;
pushes were `de4656c6..9f9be195 main -> main` and
`de4656c6..9f9be195 feature/user-book-selection -> feature/user-book-selection`.
Automatic `.github/workflows/deploy.yml` deployed on the push to `main`.

Verbatim verification is in `DEPLOY-VERIFY.md`. At verification,
feature worktree = parent local `main` = `Agaseeyyy/main` =
`Agaseeyyy/feature/user-book-selection` = VPS HEAD (code deploy verified at `9f9be195…`, final docs FF converged at `d7fa6c01…`);
VPS branch `main`, clean tracked tree, pm2 `syllabus-system` id 3 ONLINE
(↺ 77), backend health 200, frontend 200. No `ai_config`, no migration, no
apply, no history rewrite, no force push; pre-existing unrelated user work
was left untouched.

## 7. Rollback

```sh
git revert 9f9be195   # removes both code fixes and the new test file
```

The records/handoff commit is inert documentation and needs no revert. No DB,
config, `ai_config` or migration state was created by this work, so the revert
is a complete rollback.

## 8. Caveats

- The normalized fallback intentionally ignores whitespace-only differences.
  A request whose *entire* purpose is to add/remove a space would be skipped;
  this is the same class of non-content edit the pre-existing verbatim guard
  already skipped, and no such request was observed.
- Pinning applies only when the value carries `sdgIds` and no marks. A marked
  SDG topic value (not observed) keeps the model's text and relies on Fix 2.
- L4/L5 were blocked by independent live-pipeline guards, so live proof of the
  genuine-rewrite and combined reword+SDG cases comes from the harness/unit
  layer rather than a live submission; see §4.
- The clone's `_sdgIds` were empty at start; a clear-SDG live case would end
  `ALREADY_SATISFIED` by design (as noted in the paraphrase report). The clear
  path is covered by unit tests instead.
