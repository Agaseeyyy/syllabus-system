# Named-section Auto binding + Week 1 citation live check

Repo: `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`
Deployed HEAD for this receipt: `ae446152` (includes `3c5927ae`, `c3d4f11f`,
`ce7be477`, `e681b33d`, `cebb9530`, `149f47b6`, `3d6e3d71`, `d9fd2327`,
`0a5606b1`, `b60728d6`, `ecc0de71`, `cb28e825`, `4dd9ad79`, `29e31e7f`,
`713ae095`, `dec48042`, `9740db09`, `097f7310`, `43fb554b`, `5f4a4335`,
`31849014`, `0170fe2d`, `1d5591cb`, `7894505a`, `8b56c685`, `d50c9424`,
`82b4df0e`, `9c0daeef`, `bd3700ed`, `6d1ea454`, `2eb9b4b5`, `155a228d`,
`ae446152`)
Backend: `http://127.0.0.1:5000` (parent `node --watch` process)
Date: 2026-11-29 (Asia/Manila)

Source: `dae_p2_e2` (ITA 315). All runs used disposable `qa-v6-*` DRAFT
clones; no proposal was applied. Source hash, `updatedAt`, row counts, and
proposal count are unchanged; `cleanup.json` is the receipt.

---

## 1. Before the fix

Live job `e6920a51e9ac626154915544` used the exact prompt:

> Create the learning plan for this course. For Week 1, explicitly include GAD
> policy (Gender and Development) and Responsible Use of AI as topics. Add
> measurable outcomes for gender-responsive and inclusive research practices and
> for responsible AI use. Use a formal academic tone and concise topic phrasing.

The classifier routed `learning_plan`, `course_outline`, `course_outcomes`, and
the service returned:

> This request reads as a change to learning_plan, course_outline, course_outcomes. Which section should SAM update?

even though the instruction explicitly named the Learning Plan.

`afd916c5` adds `narrowAutoRouteToNamedBinding`: when `effectiveBinding` is
`named_section` with exactly one key, the instruction names exactly that one
section, and the classifier routed that key among several, the strategy's
`sectionKeys`/`scopeKeys` route is narrowed to the named key before the
multi-key ask. Two named sections, no named section, and a named key the
classifier did not route still ask.

## 2. After the fix — exact same prompt

Job: `21cf9ea4ee62b4d773c8bc8d`
Proposal: `prop_cdc09f760b1406a02b61a6cb`
Terminal: `done`
No `SECTION_CHOICE` event; no clarification.

Week 1 content:

- Course Orientation and Foundations of Research in Computing
- Course orientation: VMG, grading system, policies, requirements, and
  consultation schedule
- Purpose and products of research in computing
- Overview of the research process and its phases
- Researcher responsibilities, ethics, and inclusive research practice
- GAD policy: gender-responsive and inclusive research practice
- Responsible use of AI in research conduct and documentation

Week 1 outcomes include measurable GAD and responsible-AI outcomes.

### Citation contract on the same run

`requiredUnits` now contains both requested authored units:

1. `GAD policy: gender-responsive and inclusive research practice`
2. `Responsible use of AI in research conduct and documentation`

The Week 1 mapping is `partial`, not `complete`, with two named gaps:

```json
[
  { "unitId": "u1", "phrase": "GAD policy: gender-responsive and inclusive research practice",
    "status": "unsupported", "reason": "requested_topic_uncited" },
  { "unitId": "u2", "phrase": "Responsible use of AI in research conduct and documentation",
    "status": "unsupported", "reason": "requested_topic_uncited" }
]
```

`reviewFromMapping` returns `advisoryVerdict: "partial"`, `rowStatus: "partial"`,
and both phrases in `uncoveredSubtopics`. The row keeps its three real catalog
citations (Oates, Newhart, Tang) unchanged; no citation was fabricated:

- `Oates, Briony J. 2022. Researching information systems and computing. SAGE.
  https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29748.`
- `Newhart, Michelle. 2023. Understanding research methods. Routledge.
  https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29253.`
- `Tang, Herman. 2021. Engineering research. John Wiley & Sons, Inc.
  https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=33169.`

This is the live proof of both fixes: the named Learning Plan was not turned
into a section-choice question, and the explicitly requested GAD/RAI topics
could no longer be reported as fully supported by generic research-methods
books. `extractRequestedConcepts` now strips the literal trailing `as topics`
from a requested theme, so the RAI unit is recognized (the first post-fix run
before `7b2f0a18` recognized GAD only and was still `partial`).

### Section choice remains correct for a real ambiguity

The add request on an existing plan:

> Add GAD policy and Responsible Use of AI to Week 1 only. Do not change any other week.

Job `593c27a1f9ab9a53a088f909` still returns the intended neutral card:

> Week 1 appears in the Learning Plan and the Course Outline. Which should I update?

Options:

- `Learning Plan only (outline can sync)` — Recommended
- `Course Outline only`

This is the good ambiguity, not the fixed misroute.

## 3. What this run does not prove

- The repaired-row path is covered separately in §6; it only runs when the
  blank-cell repair actually fills a topic cell. One sample took the
  `targetSection`/`linkedUpdates` path and persisted blank topic cells; two
  fresh rechecks did not reproduce it, so this is an intermittent gap rather
  than the normal behavior of that path.
- Topic confinement in later weeks: Week 1 always held. The six samples used
  the `EXPLICIT` prompt, which does **not** say "only" or "do not change other
  weeks"; later-week repetition violates the prompt's added confinement rule,
  not the literal request. The exact `ADD` string still returns the
  section-choice card, but a named-plan variant ("Update the Learning Plan ...
  to Week 1 only") was tested twice and changed only Week 1 (§6). No
  deterministic rewrite or guard was added.
- A non-empty Week 1 citation set for GAD/RAI: the generic books do not support
  those units, so the honest result is `partial` with two gaps. The catalog has
  no Omorog/PCW/CHED policy records.

## 4. Verification

- `backend/tests/scope-week-binding.test.js`: **16/16**
- `backend/tests/ai-week1-orientation-prompt.test.js`: **8/8**
- `backend/tests/ai-route-retry-fix.test.js`: **12/12**
- `frontend/test/section-choice-clarification.test.tsx`: **9/9**
- `backend/tests/ai-crosscutting-fixes.test.js`: **20/20** (including the
  trailing-`as topics` extraction case, named-week scope, and HTML-unit
  scrubbing)
- `backend/tests/ai-update-generation-pipeline.test.js`: **48/48**
- `backend/tests/ai-catalog-assisted-generation.test.js`: **41/41**
- `backend/tests/ai-catalog-assisted-integration-replay.test.js`: **7/7**
- `backend/tests/ai-empty-generated-cell-repair.test.js`: **18/18**
  (including the required-topic/week schema test and the DLO omission boundary)
- Broad regression (19 files): **395/395, 0 failures**
- `backend/tests/ai-citation-assessment-budget.test.js`: **13/14**. Test 5
  fails at base `98b73043` too, so it is pre-existing and unrelated.
- ESLint on changed files: clean.

## 5. Cleanup

`cleanup.json` records both clones deleted with their proposals, residual
`qa-v6-*` clones **0**, and source ITA 315 unchanged:

- hash `5abb96e8e453a8b69e4dc000e2b77d2e4a1f0f8430ee904511c94a8e30357944`
- `updatedAt` `2026-11-24T22:18:31.083Z`
- 13 LP rows / 13 outline rows
- proposal count 1

## 6. Repaired topic rows — live receipt

The blank-cell repair runs after the main citation pass. `3c5927ae` re-plans
citations for exactly the repaired topic rows, reusing the request's assessment
run and budget; non-repaired rows are restored byte-for-byte. The receipts
below ran on parent HEAD `96c306f2`, after restarting the watch child
(`PID 628098`, started 05:21:34). Two earlier samples ran a child that predated
`ce7be477`; they are excluded because the re-plan code was not loaded.

| run | job | proposal | repaired cells | citation passes | rows 1 / 10 / 11 (0-based) |
|---|---|---|---|---|---|
| `replan-1` | `03fe36d8b74c905803e3c4bc` | `prop_0bd13ca0fdc7aa74f086ee65` | 5 | 2 | `partial(2)` / `unavailable(0)` / `unavailable(0)` |
| `replan-2` | `ae6e5fcb8def405c1e7fe926` | `prop_f96f6775119ee12b70be4101` | 0 | 1 | `complete(3)` / `unavailable(0)` / `complete(3)` |
| `scope-1` | `7f21a616ea45128525f7b552` | `prop_ccd1559449a27bb358dc83e3` | 5 | 2 | `partial(3)` / `complete(1)` / `partial(2)` |
| `scope-2` | `65afcd3d3cf08b3eb7593e41` | `prop_51de32baf32d1d1c24fd0be7` | 6 | 2 | `partial(3)` / `complete(3)` / `complete(2)` |
| `excl-1` | `aa15af496f4cfb803e8ca287` | `prop_71751d2cdc01b4872f0a28f5` | 3 | 2 | `partial(3)` / `complete(1)` / `complete(3)` |
| `excl-2` | `8670ed027e87795ead2005ff` | `prop_c1a6ce75ae4f7ab2e7884898` | 0 | 1 | blank topic / no metadata |

`status(sources)` is the row's `referenceMapping`; every repaired row now has
mapping/review metadata instead of disappearing from the group metadata. The
pre-fix run `prop_810e76242b4dd45cbedf579a` had reviews only for rows
`0,2–5,7–9`; rows 1/10/11 were absent. The second pass is a real planner
call, not a synthetic `complete`: `scope-1` reported

> Component-level citation planning: 1 complete, 2 partial, 0 without support,
> 3 uncovered component(s). Searches: 0 campus, 0 backup; 14 evidence pair(s).
> Assessment calls: 17/32; elapsed 49s/240s.

The budget is shared: `replan-1` went from `9/32` on the main pass to `22/32`
after the re-plan. Week 1 stays `partial` in all six runs with the same two
gaps (`u1`, `u2`, `requested_topic_uncited`); no citation was invented, and
rows with sources carry the catalog URLs.

`excl-2` carried `targetSection` + `linkedUpdates` and left three blank topic
cells unrepaired, so no re-plan could run. Rechecks after the report
(`f20fa515cf768906a80ecd74`, `408a41174a7623b0ca47eddd`) had no blank rows and
repaired normally. Local validation of the `excl-2` proposal returns
`valid: true`; its candidate contents keep the three empty `content_area` cells,
and `findBlankGeneratedCells` detects exactly those three. So the blank-cell gap
is real when it occurs and apply would write the blanks, but it is intermittent
(1 occurrence in 3 relevant samples), not a proven consequence of the
repaired-topic re-plan. Guard added in `cebb9530`/`4bbde238`
(`guardRegeneratedLearningPlanCells`): running it on the stored `excl-2`
proposal now fails closed with

> `EMPTY_GENERATED_CELL`: Generated Learning Plan row 2 has an empty required
> cell "content_area" (empty required cells cannot be saved); nothing changed.
> Retry generation.

Two live rechecks after `cebb9530` (`8c518562b9a5105eb46bf081`,
`417d4f4cdb491b62610ed589`) had no blanks, so the guard did not need to fire
live; the stored artifact is the direct proof. The focused blank-cell file is
18/18 and the current 19-file regression set is 395/395.

### Historical theme samples before the policy decision

All six samples used `EXPLICIT` from `run.cjs`: "Create the learning plan for
this course. For Week 1, explicitly include GAD policy ... and Responsible Use
of AI as topics. ..." It does not say "only" or "do not change any other week."
The table therefore records compliance with the prompt's **added exclusive
interpretation**, not a violation of the literal request.

| run | prompt variant | later-week theme rows | exclusive rule met? |
|---|---|---|---|
| `replan-1` | scoped branch replaces general rule | Weeks 2–3 (both themes) | no |
| `replan-2` | same | none | yes |
| `scope-1` | + later-week verification | Weeks 2–3 (both), Week 18 (responsible AI) | no |
| `scope-2` | same | Weeks 2–3 (both) | no |
| `excl-1` | + `FOR Week 1 ONLY` header | Weeks 2–3 (both) | no |
| `excl-2` | same | none | yes |
| `strict-1` | current code, fresh recheck | none | yes |
| `strict-2` | current code, fresh recheck | Weeks 2–3 (gender-responsive), Week 18 (responsible AI) | no |

Eight samples, three clean under that rule. Under the final `FOR Week 1 ONLY`
header specifically: **2 clean / 4** (`excl-2`, `strict-1` clean; `excl-1`,
`strict-2` leaked). The prompt is therefore **not strict in practice**: it asks
for Week 1 exclusivity, but the model still added the themes to later weeks in
two of four final-header samples. Week 1 itself always contains both requested
topics.

Later-week repetition is **not a confirmed request violation** for the literal
`EXPLICIT` prompt, because it asks for Week 1 inclusion and does not forbid
later integration. It is a prompt-compliance limit if the product intends a
named week to be exclusive. The exact `ADD` string still returns the
section-choice card. A named-plan variant was tested four times and confined
the change to Week 1:

| job | proposal | section choice | changed rows | later rows |
|---|---|---|---|---|
| `d93338658ea4f362aa8d3e39` | `prop_dcec4a5e6175979567afc5a2` | no | Week 1 only (`content_area`, `desired_learning_outcomes`) | 12/12 byte-identical |
| `4e5f20d5ef8acc99cbaf41ec` | `prop_263d649f001afe4ef6461125` | no | Week 1 only (`content_area`, `desired_learning_outcomes`) | 12/12 byte-identical |
| `7c3b6abfb32965e2b1a921fd` | `prop_bbdd5a08ad5bb909423cb926` | no | Week 1 only (`content_area`, `desired_learning_outcomes`) | 12/12 byte-identical |
| `e5ef063a019c2e1e60584f5d` | `prop_06b28961968631ac99f6b6b3` | no | Week 1 only (`content_area`, `desired_learning_outcomes`) | 12/12 byte-identical |

The instruction was: "Update the Learning Plan. Add GAD policy (Gender and
Development) and Responsible Use of AI to Week 1 only. Do not change any other
week." All four proposals validated as `valid: true` with no errors. This is
the true confinement path; it is strict because it runs through document
operations, not because the free-form prompt is obeyed. The eight `EXPLICIT`
samples above did not ask for "only." No deterministic guard or rewrite was
added.

### Chosen policy: include, not exclusive (`149f47b6`)

The instructor's “For Week 1, include ...” is a **required target, not an
exclusive scope**. The exclusive `FOR Week 1 ONLY` branch now fires only when
the instruction explicitly says “only” or “do not change other weeks”. This
supersedes the historical strictness metric above: later integration under the
non-exclusive prompt is allowed, not a leak.

Post-change live samples (`EXPLICIT`, current code):

| job | proposal | terminal | Week 1 | later weeks | mapping |
|---|---|---|---|---|---|
| `5a51d75b7b66a134b17f0766` | `prop_5dc48ccb032e756513dc87ae` | done | both themes | integration present in Weeks 2–18; allowed by policy | `partial`, `u1`/`u2` gaps |
| `bbdb97ea88b966f14f818072` | — | failed | — | — | — |

`bbdb97ea…` failed with `EMPTY_GENERATED_CELL`: the blank-topic guard caught a
blank `content_area` on row 2 and saved nothing. This is the first live trigger
of that guard; it is a separate generation-quality issue, not the theme policy.
The true “to Week 1 only” operations path remains strict 4/4.

### Blank-topic root cause and schema fix (`3d6e3d71`)

The blank topic was **not** a citation or merge drop. The full-document schema
built by `buildZodSchema` used plain `z.string()` for every learning-plan field;
I verified that `content_area: ""`, `"   "`, and `"<p></p>"` all passed it.
`coerceAiStringsFromStructure` also turns a missing/null model field into `""`
before Zod. So a model omission became a schema-valid blank, citation planning
skipped the row, and `verifyCoreCellOccupancy` was the first hard rejection.

The fix requires `learning_content` and `week_range` to contain non-empty,
non-whitespace text at the schema boundary. It rejects empty/missing values
before citation planning; HTML-only blanks remain a guard case. No auto-retry
was added.

Post-fix live samples (`EXPLICIT`, current code) all completed with no blank
rows and Week 1 containing both themes:

| job | proposal | blank rows | Week 1 mapping |
|---|---|---|---|
| `186fc4732161e4b3db5dfba8` | `prop_23230b0f5ecd52fb2aa6c92a` | 0 | `partial`, `u1`/`u2` gaps |
| `22a33eb0914911fbfc83f49b` | `prop_5fa68b1b81d53a76cf20da79` | 0 | `partial`, `u1`/`u2` gaps |
| `2f3cc2db8749b8c68318c092` | `prop_b8be62a18651e8430e1dfefd` | 0 | `partial`, `u1`/`u2` gaps |

The guard remains as defense in depth. The focused blank-cell file is 17/17;
the 18-file regression set is 376/376.

### Pre-citation repair and removed re-plan (`d9fd2327`, `0a5606b1`)

Blank repair now runs immediately after generation, before SDG mapping and
citation planning. The post-citation `repaired-topic-citation-replan` module
and its tests were deleted; `persistGeneratedProposal` is persistence-only.
The repaired event now precedes the citation plan.

| run | repaired cells | citation passes | assessment calls | review | total |
|---|---:|---:|---|---:|---:|
| `schema-live-3` (before) | 3 | 2 | 27 (`10+17`) | 22.1s | 86.2s |
| `precite-2` (after) | 3 | 1 | 20 | 0.102s | 84.3s |
| `precite-3` (after) | 6 | 1 | 12 | 0.171s | 84.1s |
| `precite-final` (after) | 5 | 1 | 20 | 0.241s | 97.7s |

`precite-final` total is higher because model latency moved; the controlled
changes are the removed second pass and the review phase. No-repair after
samples also stayed at one pass with ~0.2s review.

Output comparison: all post-change runs kept Week 1 containing both requested
themes, `mapping: partial` with the same `u1`/`u2` gaps, and **0 blank rows**.
Exact prose and later-week integration differ because generation is stochastic;
the contract is unchanged.


### Blank-cell root cause: instruction scrub, not model omission (`ecc0de71`)

The model did **not** generate the empty cells. In three instrumented live runs
(`diag-4` `07c8d5b0ed515327c4e025ac`, `diag-5` `406832ba1fbf274eb8593ffa`,
`diag-6` `4404365e67838430774b39f0`) the raw learning-plan JSON contained a
filled `content_area` and `desired_learning_outcomes` on all 13 rows. The
blanking happened **after** Zod validation, inside `scrubInstructionBleed`:

- It split each cell only on newlines, so an HTML cell emitted as one line
  (`<p>…</p><ul><li>…</li>…</ul>`) was tested as **one unit**.
- `isFreeOfInstructionBleed` rejected that unit when it contained an
  instruction word absent from the course title/description. The observed
  triggers were `inclusive` and `learning` (from "learning plan").
- A rejected unit was replaced with `""`, blanking the whole cell. The required
  topic/week schema had already passed, so `repairBlankGeneratedCells` was the
  first step to see the blank.

The repair paths matched the scrub simulation exactly:

| run | raw cells | scrub would blank | repair filled |
|---|---|---:|---|
| `diag-4` | 13/13 filled | 5 (`1.content_area`, `10/11.desired_learning_outcomes`, `10/11.content_area`) | the same 5 |
| `diag-5` | 13/13 filled | 4 (`10/11.desired_learning_outcomes`, `10/11.content_area`) | the same 4 |
| `diag-6` | 13/13 filled | only flagged sub-lines (newline-separated HTML) | none |

`diag-6` is the control: the same words (`learning`, `inclusive`) were present,
but the model happened to emit newline-separated HTML, so only the flagged
line was dropped and the cell stayed non-empty. The symptom therefore depended
on the model's HTML formatting, not on missing content.

Fix `ecc0de71`:

- Scrub complete HTML block units (`p`, `li`, `h1`–`h6`, `div`) and
  `<br>`/newline segments, preserving inline markup; a rejected bullet no
  longer empties its siblings.
- Remove empty list/paragraph wrappers left behind.
- Treat generic syllabus/pedagogy words (`learning`, `outcomes`, `measurable`,
  `formal`, `academic`, `tone`, `concise`, `phrasing`, `include`, `practice(s)`,
  `inclusive`) as non-bleed on their own; off-course nouns still trigger.
- The all-bleed case still empties the cell, so the guard/repair fallback is
  unchanged.

Live after the fix (`ecc0de71`):

| job | proposal | repaired cells | passes | Week 1 | mapping |
|---|---|---:|---:|---|---|
| `5ed9caccf857a4fa4f46e793` | `prop_1205eb0d3ae204c9d9a99c42` | 0 | 1 | both themes | `partial`, `u1`/`u2` |
| `e0352cdfc0b202703b53279f` | `prop_501e993c047588a7210b5ca7` | 0 | 1 | both themes | `partial`, `u1`/`u2` |
| `5894cc674c65156925f54976` | `prop_1608f4a4ab4b69d7a31c931b` | 0 | 1 | both themes | `partial`, `u1`/`u2` |

All three had **0 blank rows**. The previously dropped content survived:
"learning log" appeared in 1 row and "inclusive" in 4–6 rows per run. Total
time was 77.5s/80.1s/79.0s, with 47.6s/55.5s/50.8s in citations and
0.26s/0.18s/0.16s in review; the difference from the prior 84–98s samples is
model-latency noise, not a pipeline change.

Evidence: `blank-cell-root-cause-evidence.json`.


### Post-LLM deterministic audit (`4dd9ad79`)

Every post-generation step that can change content was traced to its commit:

| Step | Commit | Verdict |
|---|---|---|
| Instruction-bleed scrub | `bdbf1df9`, allowlist `e1500335` | **Culprit** — one-line HTML blanked whole cells; fixed in `ecc0de71` |
| One-cell repair / tolerant shapes / opt-in array parse | `aa710596`, `1b9c4ee1`, `3e65585d` | Recovery for genuine omissions; kept |
| Stale Week-1 handoff overwrite | `d7c0e7a7` | Fixed; current persistence has no separate Week-1 object |
| Blank-topic guard | `cebb9530`, `4bbde238` | Fail-closed defense; kept |
| Required topic/week schema | `3d6e3d71` | Root schema boundary; kept |
| Repair before citation planning | `d9fd2327` | Removes the second citation pass; kept |
| JSON envelope repair | `6c7cd709` | Escapes interior quotes/control chars only; content-safe |
| DLO ordered-list normalization | `4010b0a4` | Rebuilds units, preserves text; content-safe |
| Reference/rubric formatting | `44b7f810`, `5db641d6` | Scope-limited to reference/rubric cells; N/A clearing is intentional |
| Row-quality partial-row gate | `b3fc10c9`, `82c19080` | **Bug found**: numeric cells counted as empty; fixed in `4dd9ad79` |
| Array-size padding | `parse-validate` | Can duplicate the last row; no live trigger observed; left for audit |
| Empty-row stripping | `output-quality` | Same numeric-cell bug; fixed in `4dd9ad79` |

The numeric gate could mark a row with numeric cells as "mostly empty" and
spend a full quality retry; `stripAllEmptyRows` could also drop a numeric-only
row. `isEmptyStr` now treats only null/undefined/blank strings as empty, and
the chunked empty-row check uses the same rule.

Live after `4dd9ad79`: job `b88ca3ab24f2bec5726c7ff5` / proposal
`prop_f952525b7f267e74c65103be`, one citation pass, **0 repaired cells**,
**0 blank rows**, Week 1 both themes, `partial` with `u1`/`u2`. Total 84.4s.

The remaining retry boundaries are not duplicates of a deterministic step:
schema/JSON retries answer malformed output, the quality retry answers
structural (week/schedule/rubric) defects, and the blank-cell repair answers
genuine omissions. None fired as a redundant pair in the post-fix samples.

Audit receipt: `post-llm-deterministic-audit.json`.


### DLO has two possible blank sources (`713ae095`)

The scrub finding does **not** mean every blank DLO came from post-processing.
There is an earlier-layer path as well:

- The fresh-generation schema requires `learning_content` (topic) and
  `week_range`, but **not** `learning_outcome` (DLO).
- `coerceAiStringsFromStructure` turns an omitted/null DLO into `""`.
- Zod accepts that row; `findBlankGeneratedCells` is the first step to see it.

A focused test now documents this boundary: omit DLO from a row, run the real
coercion and schema, and the row passes with
`desired_learning_outcomes: ""`; the repair target is exactly that cell.
The repair remains the cheaper recovery — making DLO schema-required would
turn a targeted one-cell repair into a full schema retry.

What the prompt can do without adding calls: the shape guide now says the
topic-outcome column is **REQUIRED on every row**. The schema stays unchanged
so a genuine omission is repaired, not re-generated wholesale.

Live after `713ae095`:

| job | proposal | repaired cells | DLO repairs | blank rows | Week 1 |
|---|---|---:|---:|---:|---|
| `c63912aaffe210d80962c6dc` | `prop_76907c90439cb8536a162d9e` | 0 | 0 | 0 | both themes |
| `ab6ed53409c85e3e8723beec` | `prop_104aea07d3d989211c668f8a` | 0 | 0 | 0 | both themes |
| `259195898bbb72581eb27c9c` | `prop_da084be87ae7d1b8e957bd9c` | 0 | 0 | 0 | both themes |

All three had DLO filled on all 13 rows, one citation pass, and the same
`partial` mapping with `u1`/`u2` gaps.

The distinction for future failures: a DLO blank that appears **after** a
successful parse and before repair is post-generation (scrub or another
mutator); a DLO that is already missing/empty at coercion is the earlier
layer. The repair event alone does not tell them apart; the raw generation
payload does.


### Delta row contracts required server-owned citations (`9740db09`)

This is an earlier-layer retry boundary, not post-processing. The APPEND
schema and prompt required **every** editable field to be present and
non-empty, including the learning plan's `references` column:

```text
append REJECT newRows.0.references: Each new row must carry a non-empty "references".
rows   REJECT rows.0.references:   Each new row must carry a non-empty "references".
```

Weekly citations are server-planned; a new row has no saved bibliography.
The model therefore had to invent a citation or exhaust the repair retries.
`9740db09` removes the references column from the APPEND contract only; the
shape guide, prompt and schema now ask for the teaching cells. New rows keep
an empty references cell until the citation path fills it. The focused test is
`ai-delta-references-boundary` **2/2**.

Still open, deliberately: `section_rows` (REGENERATE) and `replace_row` keep
the references cell in their contracts. Excluding it there is not safe yet:
`applyGroupToContents` replaces the whole array for REGENERATE, so a omitted
references cell would erase saved citations. That needs a preservation-aware
merge (restore by `_rowId`/row index) before the schema can drop the column.

Audit status so far:

- layer bug / fixed: instruction scrub (`ecc0de71`), numeric row gate
  (`4dd9ad79`), DLO prompt gap (`713ae095`), APPEND references (`9740db09`);
- layer bug / fixed: section_rows/replace_row references (`43fb554b`);
- deterministic risk / no live trigger: `fixLoopArraySizes` pads by cloning the
  last row;
- genuine model-output boundaries: schema/JSON retries, week/schedule/rubric
  quality retries, targeted blank-cell repair.


### Row regeneration references are server-owned (`43fb554b`)

The delta row contracts now separate the three operations:

- **APPEND** (`9740db09`): references is excluded from the schema/prompt; a new
  row has no saved bibliography.
- **REGENERATE** (`43fb554b`): references is optional in the schema but omitted
  from the prompt. The merger restores the saved citation by `_rowId`; a row
  without an id reuses the same index only when its mapped week (or topic)
  still identifies the saved row. A new row inserted above the saved rows does
  not inherit the old row's bibliography.
- **REPLACE** (`43fb554b`): references is omitted from the prompt. The merger
  always keeps the saved non-blank bibliography, even if the model emits
  `"MODEL-REF"` or `""`. A whole-row `authorization.fields` list cannot express
  a citation-specific grant, so model-provided references are not trusted here.

The focused file is **12/12** at `43fb554b`; the latest 19-file regression
set is **395/395**. A live confirmation then exercised both paths against the
real provider (see below). The follow-up prompt-context fix `0170fe2d` takes
these to **13/13** and **396/396**.

Remaining deliberate behavior: on REGENERATE, a non-blank model-provided
reference is still accepted when the saved cell is blank or when the row has no
saved counterpart. The prompt says not to emit the column, so a compliant model
never takes this path; it exists as tolerant parsing, not a requirement.


### Live row-reference confirmation (`43fb554b`)

Run at `2026-11-29T12:59:34.735Z` against source `dae_p2_e2` with the real delta
prompt builders, schemas, provider call, and `applyGroupToContents`. No HTTP
proposal was created or applied.

| Path | Model output | Reference result |
|---|---|---|
| `section_rows` / REGENERATE | 13 rows, references key omitted | 9/9 saved non-empty citations preserved; 0 lost, 0 blanked |
| `replace_row` / REPLACE (Week 8, row 5) | 1 row, references key omitted | saved `Easterby-Smith` citation preserved; 0 lost, 0 blanked |

The REGENERATE output shape excludes references and the prompt says not to emit
the column. The REPLACE prompt contains the same prohibition and no references
shape. Both applied results keep 13 rows. Source hash and `updatedAt` are
unchanged (`5abb96e8…`, `2026-11-24T22:18:31.083Z`).

The same live run exposed a separate prompt-context defect: the REPLACE
prompt's `CURRENT CONTENT` section rendered `(no saved content)` because
`readOnlyValueOf` received one row object rather than an array. The model still
produced the requested Week 8 replacement and the merger preserved its
citation, but the saved row was not visible as read-only context.

Fixed in `0170fe2d`: `buildReplaceRowPrompt` now projects the saved row onto
the output field names and passes a one-row array. `references` and `_rowId`
stay out of the prompt; the server-owned citation contract is unchanged.
Focused coverage is **13/13** and the latest 19-file regression set is
**396/396**.

Raw counts are in `row-references-live-confirmation.json`.


### Citation-phase week-gap parallel discovery (`7894505a`)

Identical live fill request on two disposable `qa-v6` clones with the
learning-plan references cleared; no proposal was applied.

| Run | Job | Citation phase | Week-gap | Discovery-only | Judge waves | Coverage |
|---|---|---|---:|---:|---:|---:|---|
| Serial | `ab42ea55b3dcd227e3ecfff0` | 33,796ms | 32,189ms | 18,247ms | 13,942ms | 11/11 |
| Parallel | `f7aa88a9bb4681354702c832` | 23,712ms | 22,486ms | 10,196ms | 12,290ms | 11/11 |

Citation phase: **-10,084ms (-29.8%)**. Discovery-only: **-8,051ms
(-44.1%)**. Both runs replayed the same 55 candidates, used 12/32 assessment
calls, completed all 11 weeks with 0 uncovered components, recorded 0
timeouts, and produced the same 11 non-empty references + 2 empty cells. The
reference arrays are byte-identical.

Source `dae_p2_e2` is unchanged (`5abb96e8…`, `2026-11-24T22:18:31.083Z`,
13 rows); 0 residual `qa-v6-*` clones. Tests: week-gap **32/32**, seven-file
focused set **92/92**, 19-file regression set **396/396**, ESLint clean.

Raw receipts are in `citation-weekgap-parallel-ab.json`.


### Live generation progress detail (`8b56c685`, `d50c9424`)

Full generation on a disposable clone of `cmwyup06w0002x9senft5wi4n` with six
selected books; no proposal was applied. Generation still uses 2-second
polling, not SSE.

The five top-level steps are unchanged. The UI now receives an optional
`detail` for the active step:

| Active step | Detail |
|---|---|
| `outcomes` | Generating course and program outcomes |
| `learning_plan` | Drafting weekly topics and schedule → Reviewing library evidence → Rendering weekly plan details |
| `assessment` | Generating assessment tasks |

Live transition check:

- Before the transition fix (`cf599c81…`): `assessment` entered with a null
  detail because its chunk started while `references` was current.
- After `d50c9424` (`b45fb446…`): `assessment` published
  **“Generating assessment tasks”** while active.

The full run still took **147.8s** because the evidence oracle consumed its 60s
budget; this change is UX-only and does not alter citations, generation, or
budgets. Backend/ frontend tests: 19-file regression **396/396**, frontend
ESLint and `tsc --noEmit` clean. The coordinated-generation file remains
**4 pass / 1 pre-existing failure at HEAD**; the progress test passes.

Source clone was deleted; source unchanged; 0 residual `qa-v6-*` clones.

The GitHub Actions–style run card is deployed in `9c0daeef`: workflow header,
completed/total count, status pill, elapsed time, connector rail, completed
checks, active spinner with expanded detail, and queued rows. It is an
`actions` variant used only by the AI panel; import/template progress is
unchanged. Frontend ESLint and `tsc --noEmit` are clean.

### Collapsible step history (`6d1ea454`, `2eb9b4b5`)

Completed run steps now keep their narration and can be expanded, matching
GitHub Actions. The backend adds a bounded `detailHistory` of
`{ step, detail }` pairs (maximum 20, exact pairs deduplicated) to every
progress payload from the full and split-section emitters. The single
`detail`, `steps`, `done`, `current`, and `total` fields are unchanged.

Each run row is a disclosure control when it has notes: the active step is
expanded by default, a completed step expands on click, and a pending step
without notes stays non-expandable. `aria-expanded` and `aria-controls` are
set on the row buttons, and the active row keeps `aria-current="step"`.

Live full run (`c9340ecfac5cee249e75aeef`, six selected books, no proposal
applied) captured six history entries:

```text
outcomes:       Generating course and program outcomes
learning_plan:  Drafting weekly topics and schedule
learning_plan:  Reviewing library evidence
learning_plan:  Rendering weekly plan details
course_outline: Projecting the course outline
assessment:     Generating assessment tasks
```

`sections` took **123.7s**; the run completed and cleaned up. The backend
marked `references` done while `assessment` was still current, because the
coordinated pipeline prepares it before marking the plan done. The run card
clamps completion to display order (`ae446152`), so `references` stays
**queued** until `assessment` finishes, then both check off together. It has
no history entry because it was never the displayed step.

Checks: actions/collapsible component tests **5/5**, 19-file regression
**396/396**, backend ESLint clean, frontend ESLint clean, frontend
`tsc --noEmit` exit 0. The full frontend suite is **348/349**; the one failure
(`topic-sdgs.test.tsx`, SDG preselection) reproduces at HEAD without this
diff. The coordinated-generation file remains **4 pass / 1 pre-existing
failure at HEAD**; its progress-history test passes.

Raw receipts are in `generation-progress-detail-live.json`.

Compact receipts are in `repaired-row-evidence.json`; full poll/proposal dumps
remain in the working tree for audit.
