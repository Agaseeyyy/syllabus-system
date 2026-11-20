# §67 — weekly reference spacing + URL/list default-left in export

**Scope:** implementation + tests + live-data export proof. Repo `syllabus-system-book-selection`, starting HEAD `c8a9bb397efe61013742096e85a672c66e95210a` (branch `feature/user-book-selection`). DB `syllabus_catalog_prod_clone_20261103` (verified in `backend/.env`). Backend :5000 / frontend :3000. Pre-existing dirty tree (`frontend/next.config.ts`, untracked files) left untouched; frontend source untouched.

**Artifacts:** raw logs/JSON/PNG in `/tmp/opencode/ref-format-fix/`; durable copies here. Cookies via `refresh-login.mjs` pattern, every curl used `-H "Cookie: …"` (never `-b`).

## Code changes (file:line)

Spacing — ONE shared helper, all eight writer/hash joins converted:

| File:line | Change |
|---|---|
| `backend/src/modules/ai/references/citation-matching.js:11-23,379-380` | new `REFERENCE_CELL_SEPARATOR = "\n\n"` + pure `joinReferenceLines(lines)` (trims, drops empties, joins with blank line); exported |
| `backend/src/modules/ai/references/index.js:9,25-26` | helper + separator re-exported from the references capability |
| `backend/src/modules/ai/references/topic-citation-planner.js:30,1212,1300,1312` | three cell/hash joins → helper |
| `backend/src/modules/ai/references/topic-citation-bindings.js:19,189` | validator fallback join → helper (separator-sensitive hash) |
| `backend/src/modules/ai/generation/reference-postprocess.js:10,711,1274,1355,1414` | four cell/hash joins → helper |
| `backend/src/modules/ai/generation/operation-run.js:15,397` | dedup join → helper |

Exact helper:

```js
const REFERENCE_CELL_SEPARATOR = "\n\n";
function joinReferenceLines(lines) {
  return (Array.isArray(lines) ? lines : [])
    .map((line) => String(line ?? "").trim())
    .filter(Boolean)
    .join(REFERENCE_CELL_SEPARATOR);
}
```

Alignment — single read-time boundary in `backend/src/modules/templates/builder/docbuilder.js:58-92` (exported at `:332` for unit tests):

```js
function paragraphContainsUrl(paragraph) {
  return /https?:\/\//i.test((paragraph.runs || []).map(run => run.text || "").join(""));
}
// ...inside applyDefaultAlignment:
const isList = Boolean(paragraph.list) || paragraph.hangIndent > 0;
const fallback = isList || paragraphContainsUrl(paragraph) ? "left" : "both";
const authoredAlignment = paragraph.jc === "both" && isList ? undefined : paragraph.jc;
return paragraph.type ? paragraph : { ...paragraph, jc: authoredAlignment ?? alignment ?? fallback };
```

Narrowing the old `fallback === "left"` demotion to `isList` is mandatory: without it an explicit `text-align: justify` on a URL paragraph would be silently changed to left. Precedence after the change: explicit inline alignment > configured `defaultAlignment` > `left` (URL/list) / `both` (other). Editor CSS default stays justified — **scope is export (DOCX/PDF) only**, as requested. No storage/hash/config migration; old single-`\n` cells stay valid.

## Tests (verbatim)

- New `backend/tests/ai-reference-formatting-67.test.js`: **17/17 pass** — helper trim/drop-empty/`\n\n`; every writer uses helper (static source check); `\n` vs `\n\n` extractor parity; hash consistency; `validateRowMapping` with `renderedCell` and via fallback; legacy single-`\n` cell extract/validate; `parseHtmlToParagraphs` 3 paragraphs with empty middle; URL→left; explicit justify preserved; explicit left/center/right; configured alignment wins; prose→both; list/hangIndent→left; mixed document; table recursion; `buildFillArgument` fill-plan `jc` values (`["left","both","left"]`) and explicit-alignment controls.
- Focused suites (`ai-reference-html-shape`, `ai-update-generation-pipeline`, `ai-citation-selection-refusals`, `ai-rubric-wrapper-fixes`, `ai-topic-citation-contract`, `ai-update-endpoints-and-versioning`, new suite): **273 tests / 271 pass / 2 fail** — both are known baseline failures (`Real Learning Plan fields append three distinct rows...`, `RF01/RF02: reference generation grounds three additions...`); **zero new** vs `retest-r12/final2-failures.txt` and vs clean-HEAD baseline (206/204/2).
- FULL backend suite: **1756 tests / 1711 pass / 38 fail / 7 skip**; failure-name diff vs `final2-failures.txt` **zero new / zero missing** (`diff` IDENTICAL).
- ESLint changed files (11 files): **6 errors, 0 warnings** — byte-identical to HEAD (5 `exampleContent`/`no-useless-assignment` in `reference-postprocess.js`, 1 `no-unsafe-finally` in `topic-citation-planner.js`); **zero new**.

Tests updated because they encoded the old single-`\n` output assumption (logical assertions now use `citationLinesFromReferenceText`, or literal `"\n\n"` where the separator itself is the point):
1. `ai-citation-selection-refusals.test.js` — 3 retained-line cases (`:1128`, `:1148`, `:1183`).
2. `ai-topic-citation-contract.test.js` — 5-source cell (`:1259-1261`), stub hash (`:1502`), fused-cell repair (`:1511`).
3. `ai-update-endpoints-and-versioning.test.js` — v4 mixed-snapshot mapping `citation` construction (`:404-406`).

## Live proof (TEST fixtures only; user draft `cmwox7n08…` untouched)

Fixture setup: created `ref_format_test_it101_20261121` from the archived IT 101 TEST clone `weekgap_test_it101_20261121` with all 13 `learning_plan[].references` cleared; original fixture restored/archived. Final DB state is exactly the original four syllabi (user draft `updatedAt` still `2026-11-20T16:14:06.302`; original fixture refs byte-identical — `lp-refs-before.json` = `lp-refs-after.json`). TEST clone deleted after proof.

Generation submissions (4 total: 3 reached the model, 1 pre-flight reject):

| # | jobId | shape | outcome (verbatim error) | ms |
|---|---|---|---|---|
| 1 | `c81dbbecb702cf90a3875999` | segment / LP, populated fixture | `The request produced no reviewable changes. Nothing was saved. Tried 7 retained and 5 post-block shared candidate/component pair(s); 2 and 2 component(s) supported respectively. Shared block searches: 0. Attempts may reuse a decision or remain unassessed when the budget ends.` | 40,208 |
| 2 | `45bee189278e6aea62931800` | segment / LP, cleared clone | `The request produced no reviewable changes. Nothing was saved. Tried 13 retained and 7 post-block shared candidate/component pair(s); 6 and 0 component(s) supported respectively. …` | 40,860 |
| 3 | `3565058c5bd9ffc45ce1c060` | full (pre-flight) | `The instruction reads as a learning_plan-only change, but you chose a full-syllabus regeneration. Choose either the learning_plan-only change or a full regeneration.` | 10,066 |
| 4 | `946c9fb08d54a62aa21bba19` | segment / LP, cleared clone (new backend) | `The request produced no reviewable changes. Nothing was saved. Tried 11 retained and 7 post-block shared candidate/component pair(s); 4 and 0 component(s) supported respectively. …` | 40,481 |

Run 4 events: `citation_selection "Final selection refused 3 supported source(s) with uncovered edges (additions_disallowed 3)..."` and `citation_plan "Component-level citation planning: 6 complete, 0 partial, 0 without support, 5 uncovered component(s)."`. This is the documented pre-existing fixture/template blocker (bibliography additions disallowed on the clone template), not a regression from this change. **No proposal was produced, so no live apply was possible** — applies and generation-produced `\n\n` cells are ANALYZED-NOT-RUN live (covered by the new deterministic tests). The local backend was restarted after the code change so all probes ran against the new build.

Read-time export probe on real fixture contents (`export-probe.json`, new builder on live DB data):

- fixture `weekgap_test_it101_20261121`, `learning_plan.references`, cellIndex 5, 13 rows, 6 with URL, 0 with `\n\n` before (old content unchanged).
- two real stored book lines joined through `joinReferenceLines` → cell verbatim:
  `3G E.-Learning. 2019. Computer systems and networking technology. 3G E-Learning. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=28069.\n\nBhardwaj, Akash. 2021. Computer fundamentals. Random Publications. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=11288.`
- extractor parity `true`; `parseHtmlToParagraphs` → 3 paragraphs (second empty); fill-plan `jc = ["left", "both", "left"]`; single-URL old cells → `jc="left"`; explicit `text-align: justify` control → `jc="both"`.

Real PDF export: `POST /api/v1/syllabus/weekgap_test_it101_20261121/preview-pdf` with in-body `contents` (no DB write) → HTTP 200, 1,387,946 bytes, 27 pages. `pdftotext` + page 6 render (`references-page.png`, `references-cell-crop.png`) show the two books separated by a visible blank line and the long URL wrapping normally with **no letter-spacing stretch**; justified prose in neighbouring cells remains justified (global default not flipped). No proposal click / no user-draft click.

## Deploy status

**NOT PUSHED / NOT DEPLOYED — STOP RULE invoked.** Gates are green, but the live-generation attempts produced unexpected no-proposal results; per `DEPLOY … STOP RULE: unexpected result → no push, report verbatim`, nothing was pushed to `Agaseeyyy main` and no VPS deploy was performed. Code/records/docs were prepared locally only. Mind memory was not updated with a "deployed" claim. Rollback if later pushed: revert the single code commit (plus records/docs commits).
