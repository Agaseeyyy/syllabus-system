# §98 — Ordered-list formatting for generated topic-outcome cells

## Diagnosis (read-only)

Raw §97 proposal values (`test-records/co-in-learning-plan/fix/*-generated-dlo.json`)
were already HTML, but inconsistent: IT 101 rows came back as `<ul><li>…</li></ul>`
(bullets), a few courses emitted `<ol>`, and some carried a leading
`<p><strong>Week N objectives:</strong></p>` heading. The plain-text view shown in
`RECORD.md`/the review line diff strips tags, so instructors saw separate lines
without numbering. No manual `1.`/`1)` prefixes were found in the live samples,
but the prompt did not forbid them, so double-numbering was possible.

`learning_outcome` is a `learning_outcome`-role field; the generation schema carries
all cell values as `z.string()`, so HTML survives generation, proposal validation and
apply. The bounded edit path (`applyTextOperation`) rejects markup in replacement text
and already has a `set_list` ordered operation, so deterministic conversion is applied
only on the fresh-generation proposal path.

## Fix — one revertible code commit

- `backend/src/modules/ai/generation/learning-outcome-list.js` (new): deterministic
  converter. 2+ units → one `<ol><li>…</li></ol>`; strips manual `1.`/`1)`/`(1)`/`1 -`
  prefixes; converts `<ul>`, `<p>`-separated, `<br>`-separated and newline-separated
  values; preserves inline `<strong>/<em>/<a>`; keeps a single `<ol>` byte-for-byte and
  never nests lists; single outcome → paragraph; empty/whitespace unchanged; keeps a
  topic heading outside the list instead of numbering it.
- `fresh-generation-proposal.js`: applies `normalizeGeneratedValue` to **generated**
  values only, before the baseline merge — so restored/previously saved draft content
  is never rewritten. Fields are selected by semantic role (`learning_outcome`), never
  by label. `course_outcome`/`outcome_code`/alignment values are untouched.
- `prompts.js`: new `buildTopicOutcomeFormatRule(structure)` — one measurable outcome
  per line/paragraph, no manual numbering, no list markup; server renders the `<ol>`.
  Added to the main + revision prompts via `getAcademicQualityBlock`, and to the bounded
  operation planner/value prompts. The §97 no-CO rule is unchanged and remains in place.
- `ai-template-schema.js`: per-field shape-guide hint for `learning_outcome` fields.

No `ai_config` change, no migration, no existing-draft migration, no schema/contract
change, no apply to any draft.

## Gates

- New `backend/tests/ai-learning-outcome-list.test.js`: **12/12** pass.
- Extended `backend/tests/ai-outcome-role-prompt.test.js`: **8/8** pass (format rule,
  one-per-line/no-manual-numbering, §97 no-CO rule intact, revision + operation paths).
- Combined new tests: **20/20** pass.
- Focused suites (generation/prompt/operation): `ai-update-generation-pipeline`,
  `ai-fresh-intent`, `ai-generation-guards`, `ai-document-operations`,
  `ai-prompt-relevance`, `ai-prompt-clarification-descriptor`,
  `ai-m8-regenerate-preservation`, `ai-coordinated-generation`,
  `ai-full-generation-performance`, `ai-row-quality`, `template-example-hydration`,
  `ai-update-endpoints-and-versioning`: **195 tests, 188 pass, 7 fail**. All 7 failures
  reproduce identically on a clean worktree at parent `d163874a` (pre-existing;
  scheduled-block/reference/dependency fixtures).
- Extra prompt/schema suites (catalog-assisted, SDG retry, topic-citation contract,
  declared roles, outcome-topic authority): **172 tests, 170 pass, 2 fail** — the same
  2 pre-existing failures reproduce on clean `d163874a`.
- `npx eslint` on 8 changed source/test files: **exit 0**.
- No full suite (no shared schema/contract change; prompt strings + one converter).

## Live verification (fresh clones, no applies, 4 of 6 runs)

Temp backend on `PORT=5002` from this worktree, same DB
`syllabus_catalog_prod_clone_20261103`, `withBookLookup:false`. Fresh DRAFT clones:
IT 101 `cmwth3td80000c9see8ual83z`, IT 4113 `cmwth3tgf0001c9se8i33ab9q`.
No proposal applied; draft contents unchanged (review opened read-only).

| Run | Course / mode | jobId | proposalId | LP rows | `<ol>` (≥2 `<li>`) | `<p>` rows | DLO w/ CO code or statement |
|---|---|---|---|---|---|---|---|
| L1 | IT 101 full/auto | `cdb35b800367feef8135e8f3` | `prop_d7f6f8257ad86e639ad47e9a` | 13 | 11 | 2 (`<p>N/A</p>`) | 0 / 0 |
| L2 | IT 101 segment `learning_plan` | `74c471a9a11cad18bd65c5e6` | `prop_9939aaff63d0bf571379001f` | 13 | 11 | 2 | 0 / 0 |
| L3 | IT 4113 segment `learning_plan` | `a5a73ae2a6484fdbd02ae251` | `prop_1764ffdb0c290af5477b4680` | 10 | 8 | 2 | 0 / 0 |
| L4 | IT 4113 full/auto | `28bfb0ad8bd16239828ef7ee` | `prop_0cf961184da4f557f50d372c` | 10 | 8 | 2 | 0 / 0 |

All four terminal `done`, no `reasonCode`. Raw L1 DLO row 1 (exactly the requested
shape):

```html
<ol><li>Recognize the institutional VMG and the course grading policies.</li><li>Describe the scope of the computing industry and the IT profession.</li><li>Identify personal baseline skills and knowledge gaps in computing.</li></ol>
```

**L5 (single outcome)** — covered without another generation run: every care-week DLO
row in L1–L4 stayed `<p>N/A</p>` (2 rows per run, 8 total), not a one-item list. Unit
tests also cover a single plain outcome → `<p>…</p>`.

**Rendered numbering evidence** (L1 review, read-only): `SAM → Review sections` diff
DOM contained one `<ol>` with 3 `<li data-diff-line="added">` items and computed
`list-style-type: decimal` (1., 2., 3.). Screenshot `review-rendered-ol.png`, details
`review-evidence.json`.

**CO / alignment regression**: L1 generated 8 CO rows and 8 alignment rows; all 8
alignment `course_objective` cells carry the exact generated CO statement with its
code. L4 generated 12 CO rows and 12 alignment rows; all 12 alignment cells carry the
exact generated CO statement with code. L2/L3 were `learning_plan`-only segment runs,
so CO/alignment sections were context and were not written. No CO code or verbatim CO
statement appeared in any of the 46 generated DLO rows.

Artifacts: `clones.json`, `matrix.json`, `L1..L4-{submit,poll,payload,generated-dlo,generated-co}.json`,
`create-clones.cjs`, `live-run.cjs`, `analyze.cjs`, `review-probe*.mjs`,
`review-rendered-ol.png`, `review-evidence.json`, `live-*.log`.

## Deploy / rollback

- Code commit: `6db1b8da8e47473e5d79fb0df568841036eda781` (one revertible backend commit). Parent local `main`
  FF'd and pushed without force to `Agaseeyyy/main` and
  `Agaseeyyy/feature/user-book-selection`; four visible refs converge. VPS relies on
  automatic CI/CD. One health check after reload.
- No force push, no `ai_config`, no migration, no existing-draft change.
- Rollback: `git revert 6db1b8da8e47473e5d79fb0df568841036eda781`; record/handoff commits may stay. Reverting
  removes the converter and the format prompt; §97 no-CO rules remain.
