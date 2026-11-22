# SDG pipeline fix — code, tests, live clone verification, deploy (§86)

Base HEAD `d0a30862` (latest at start). Clone of `cmwryejfv000190sew6arcwh3`
→ `cmws3nac900033wse4p5q2yqk` in `syllabus_catalog_prod_clone_20261103`.
Backend :5000 (restarted from this worktree with the fix), frontend :3000.
No apply to any clone proposal; source draft byte-identical before/after
(`updatedAt=2026-11-22T14:50:30.638Z`, md5 `5311f6c1b862641eb1a10ad534234ad4`).

## 1. Verified root causes (not re-derived)

- `topicSdgFieldId` points at `content_area`; `_sdgIds` is private row metadata, not an editable field.
- The operation planner/value prompts had zero SDG rules; `ReplacementTextSchema` was `string | {text,marks}`; the executor never wrote `_sdgIds`.
- The semantic mapper detects explicit annotations only (`semantic-mapping.js:73`); plain topic text → `ids: []`.
- Whole-cell `replace_text` with a plain string rebuilt the cell and flattened DOCX `<p style>/<span style>` markup.
- `weekSpanFrom()` stripped tags to spaces; split inline week runs (`Week 1`+`1`+`-12`) parsed as `Week 1`; duplicates won offer de-dup; the genuine agreeing Week 1 pair was skipped. Advisory-only card repeated on any plan edit.

## 2. Per-fix diff (all backend JS; revertible)

| Fix | File | Change |
|---|---|---|
| 1 SDG value contract | `backend/src/modules/ai/generation/operation-text.js` | `ReplacementTextSchema` object form gains optional `sdgIds: string[]` (`marks` now optional/default `[]`); plain string unchanged. |
| 1 executor | `backend/src/modules/ai/generation/operation-executor.js` | For a learning-content cell of a topic-SDG loop, writes `row._sdgIds = JSON.stringify([...new Set(sdgIds)])`; optional-mark guards; passes HTML-preservation options. |
| 1 value prompt | `backend/src/modules/ai/generation/operation-run.js` | Per-task `isTopicSdgTarget` + `currentText`; rule: copy text verbatim, return applicable `allowedCourseSdgs` in `sdgIds`, never write SDG prose/labels into text. |
| 1 planner prompt | `backend/src/modules/ai/generation/operation-planner.js` | Planner + verifier rules: SDG-only request = one `replace_text` with `findText:null` on the learning-content cell, metadata-only; never `insert_text`/new SDG paragraph. **Added after L1 surfaced the planner choosing `insert_text`.** |
| 1 footer | `backend/src/modules/ai/ai.service.js` | `_sdgIds` changes included in `includeSdgFields`; `structured:true` for groups carrying an `sdgIds` payload so the mapper renders the footer from IDs. |
| 2 HTML preservation | `backend/src/modules/ai/generation/operation-text.js` | Whole-cell `replace_text` skips writes whose normalized visible text is equivalent; genuine rewords keep block/inline wrappers (`setTextKeepingWrappers`); marked/legacy paths unchanged. |
| 3 generic vacuity guard | `backend/src/modules/ai/generation/operation-run.js` | `promisedMetadataFields` / `promisedMetadataLanded`: a promised non-text payload (`sdgIds`, generically any `foo`→`_foo`) that does not land is repaired once, then ends as neutral `ALREADY_SATISFIED` (never `done` with an empty proposal). No SDG-specific validator. |
| 4 week parser | `backend/src/modules/ai/generation/delta-validator.js` | `weekSpanFrom` joins inline runs (block boundaries only become spaces), so split spans read `11-12`, `13-15`, `16-18`. |
| 4 linked update | `backend/src/modules/ai/generation/linked-sections.js` | `teachingValue`/`hasTeachingChange` ignore `_`-prefixed metadata for changed-row detection; a week label with any agreeing pair is suppressed (dedup + substantive divergence). |
| 4 linked update | `backend/src/modules/ai/ai.service.js` | `withLinkedUpdate` computes the changed set from teaching content, not raw JSON. |

Unchanged: §72/§73/Auto routing, caps, multi-book policy, `ai_config`, migrations,
history, frontend, shared schemas, all other operation types.

## 3. Tests / gates

| Gate | Result |
|---|---|
| `backend/tests/ai-sdg-pipeline-fix.test.js` (new, 11 tests) | **11/11 pass** — split-span parsing, schema back-compat, `_sdgIds` write + byte-identical HTML, reword preserves markup, marked path unchanged, no false Week 1 card, planner rule, vacuity helpers, structured footer, `ALREADY_SATISFIED` terminal. |
| Focused existing suites (document-operations, week-violations, linked-sections, sdg-semantic-mapping, topic-sdgs, operation-references) | **121/121 pass** |
| Week suites (schedule-fit, week-violations, scheduled-blocks, scope-week-binding, week-subtopic-title-gate, linked-sections) | **72/72 pass** |
| `operation-planner`/`operation-run` pipeline suite | 43/45; 2 baseline failures |
| **FULL backend `npm test`** | 38 failures = `test-records/retest-r12/final2-failures.txt` (38); **zero new / zero missing** (`full-failures-final.txt`, `full-backend-final.log`) |
| Backend eslint on all 8 changed files | exit 0 |
| Frontend tsc/vitest | not applicable — no frontend or shared/schema/types files touched |

## 4. Live verification (clone only; 8 submissions, no applies)

Runner `live-run.mjs`; payloads, submit responses, poll logs, full jobs, proposals
and summaries are in this directory. The first L1 (job `442c22…`) exposed that the
**planner** chose 8 `insert_text` ops with appended SDG prose; the planner rule above
was added, backend restarted, and L1 re-run. All subsequent runs used the fixed planner.

| Run | Submitted | Job | Terminal | Proposal / groups | Linked cards |
|---|---|---|---|---|---|
| L1 | full/auto, no keys, exact `add topic sdgs for the content area, do not change already existing topics there` | `9dbceb17b4f9a6c1eaa22063` | `done` | `prop_343ef7dc9576475015e60ecb` — REFINE learning_plan, **8× `replace_text`** | **0** |
| L2 | segment, `[learning_plan]`, reword Week 3 topic | `b310cad17abad6cd7909e3ae` | `done` | `prop_9025a32f8d122a18ac039d8f` — REFINE learning_plan, 1× `replace_text` | **0** |
| L3 | segment, `[learning_plan]`, add note to Week 6-7 row, keep references | `8c2c9f5a22ed974fa6a383be` | `done` | `prop_96d79b84109fe8cd2906c6f8` — REFINE learning_plan, 1× `insert_text` in `content_area` | **0** |
| L4 | segment, `[course_outcomes]`, refine outcomes | `60f35555b58e51c46f867b17` | `done` | `prop_578c120f261b9a17581ccab4` — REFINE course_outcomes, **12× `replace_text`** (bold CO marks) | **0** |
| L5 | segment, `[learning_plan]`, `Regenerate the Learning Plan.` | `71ea529f5a75f0cc4d41aeaa` | `done` | `prop_3161b0c00183e7f243460eed` — REGENERATE learning_plan | **0** |
| L6 | full/auto, no keys, empty instruction | `2dcfd5b6b1ea30fdf315cade` | `failed` | none — `GENERATION_FAILED`, `AI returned invalid JSON` (provider output capped at `outputTokens=10000`, `finishReason=length` on the `course_assessment_measures` chunk) | **0** |

### L1 verbatim evidence (decisive)

All 8 instructional rows received IDs; the 2 CARE rows (Week 10/Week 19) stayed `[]`.
Value payload (row 1, verbatim):

```json
{"text":"Course Orientation Capstone Project 2 Guidelines and Deliverables","marks":[],"sdgIds":["SDG4","SDG9","SDG11"]}
```

`_sdgIds` (verbatim, all 8 instructional rows):

```json
["SDG4","SDG9","SDG11"]
```

Rendered footer appended by the server (verbatim; `content_area` is the original HTML
**byte-for-byte prefix** of the suggestion, plus this footer — no flattening):

```html
<p data-sdg-focus="true"><strong>SDG Focus:</strong><br>(4) Quality Education; (9) Industry, Innovation and Infrastructure; (11) Sustainable Cities and Communities</p>
```

Row 1 diff: `content_area` 292 → 459 bytes = original 292-byte rich HTML unchanged +
167-byte footer. `time_frame`, `references`, every other field unchanged.
`sdgMappings[].ids` = `["SDG4","SDG9","SDG11"]` on all 8; warnings `[]`
(no `grounding_gap`, no `repair`). No SDG prose added to topic text.

### L2 verbatim evidence

Planned op (verbatim instruction): *"Reword the topic in this Content Area cell while
keeping the same two-part structure and meaning: the Chapter 4 content and formatting
coverage, and the 80% system/software prototype with data process model (logical
diagram) deliverable. Keep both paragraphs, preserve the deliverable percentage and
the logical diagram reference, and do not change the week range or any other cell in
the row."*

`content_area` 301 → 304 bytes; `<p style="text-align:justify;margin-top:0.65pt;…">`
and `<span>` wrappers preserved; only `Chapter 4 Content and Formatting` →
`Content and Formatting of Chapter 4`. `linkedUpdates: []` despite a `grounding_gap`
warning — no false linked card.

### L3 / L4 / L5 evidence

- L3: no `references` cell changed; the Week 6-7-style row's citation bytes unchanged; `linkedUpdates: []`.
- L4: 12 `replace_text` operations with `{text,marks}`; outcome codes and marks preserved; `linkedUpdates: []`.
- L5: 10 rows before/after, 0 blanked populated core cells, no linked card.

### Operation-type regression

`replace_text` (L1/L2/L4), `insert_text` (L3), `REGENERATE` (L5), plus unit coverage for
`insert_rows`/`delete_rows`/`move_rows`/column ops/`merge_cells`/`split_cell`/`format_text`/
`set_list`/APPEND/REPLACE/REFINE from the existing suites — all green with zero new failures.
No SDG payload was emitted on non-learning-content targets in any live run.

## 5. False card before/after

Before (`test-records/sdg-warning/verbatim-linkedUpdate-card.json`, verbatim):

```json
[{"action":"update_summary","sourceSection":"learning_plan","targetSection":"course_outline","rows":[{"label":"Week 1","topic":"Course Orientation Capstone Project 2 Guidelines and Deliverables"}]}]
```

After: `linkedUpdates: []` on L1–L5 (and L6). Root causes removed at all three layers:
byte-identical visible text no longer rewrites the cell, `_` metadata is excluded from
the changed set, and split week spans parse to their real ranges with agreeing-label
suppression.

## 6. Deploy equality

```
code commit     244f9e236ae58f67bac079fcab568f5b0fe9db34  (fix)
docs commit     2714d48ede5fd9520b5b9a4c04b95ac1e3e3a45a  (records + handoff §86)

$ git merge --ff-only feature/user-book-selection   # parent ../syllabus-system
Updating d0a30862..2714d48e — Fast-forward
$ git push Agaseeyyy main:main
$ git push Agaseeyyy feature/user-book-selection:feature/user-book-selection

$ git rev-parse HEAD main Agaseeyyy/main Agaseeyyy/feature/user-book-selection
2714d48ede5fd9520b5b9a4c04b95ac1e3e3a45a  (x4)
$ cd ../syllabus-system-book-selection && git rev-parse HEAD
2714d48ede5fd9520b5b9a4c04b95ac1e3e3a45a
```

VPS (`my-oracle-vps`, `/home/ubuntu/projects/syllabus-system`, branch `main`,
automatic `.github/workflows/deploy.yml`):

```
HEAD=2714d48ede5fd9520b5b9a4c04b95ac1e3e3a45a   (clean tracked tree)
pm2: id 3 │ syllabus-system │ fork │ online │ ↺ 75
/api/v1/book-lookup/healthz -> 200
frontend -> 200
```

Five-way equality: worktree HEAD = parent local `main` = `Agaseeyyy/main` =
`Agaseeyyy/feature/user-book-selection` = VPS HEAD = `2714d48e…`.
This deploy-verification commit is a strict fast-forward on the same line; its
automatic deploy leaves all five refs converged on the final HEAD. No
`ai_config`, migration, history rewrite or force push.

## 7. Caveats

- L6 is a provider-side output-cap failure in the **full-generation** chunk path
  (`generateFullChunked`), which does not use any changed file; the backend log shows
  `finishReason=length, outputTokens=10000` twice. No operation-path code ran. The
  full backend suite shows no new failures. With the ≤8-run cap reached, L6 was not re-run.
- The first L1 used 1 of the 8 runs and intentionally drove the planner-prompt fix;
  the listed L1 is the post-fix re-run.
- The clone's grading_system cell differs from source in one cosmetic parenthesis run
  because the draft PATCH normalizes it; all learning-plan cells (including `_sdgIds`,
  fragmented week cells and citations) are byte-identical to the source.
- No SDG-specific validator was added; scope enforcement remains the existing
  `resolveTopicSdgs` / `validateSdgContents` gate.
