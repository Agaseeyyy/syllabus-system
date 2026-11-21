# Grading-field normalization proof (read-only, ≤2 generation runs)

Repo `87792e8a` (main = worktree; branch checked out locally `feature/user-book-selection`, HEAD matches).
DB `syllabus_catalog_prod_clone_20261103` (`backend/.env` verified). Backend :5000 = 401 (up), frontend :3000 = 200 (up). No source changes, no applies, no commits. Cookies refreshed via `refresh-login.mjs` before each run; all calls used `curl -H "Cookie: …"` / `fetch` with header (never `-b`).

## Step 1 — Code truth (quoted)

### 1. `normalizeDeterministicOutputFormatting` — `backend/src/modules/ai/generation/reference-postprocess.js:64-84`

Detector (a) rubric branch — `:35` `const RUBRIC_BEARING_FIELD = /rubric|assessment_measures/i;` and `:50-55`:

```js
function isRubricBearingEntry(entry) {
  const name = String(entry?.name ?? "");
  const example = entry?.exampleContent;
  return RUBRIC_BEARING_FIELD.test(name) &&
    typeof example === "string" && (/<table\b/i.test(example) || /\|/.test(example));
}
```

Detector (b) references branch — `:41` `const BOOKS_SHAPED_EXAMPLE = /^\s*(books|references)\s*[\r\n]/i;`, `:42-48` requires `/reference|bibliograph/i.test(name)`, `exampleContent.length >= 200`, and the heading regex.

Gate and explicit exclusion — `:67-83`:

```js
if (typeof key !== "string" || typeof result?.[key] !== "string") continue;   // :67
if (isRubricBearingEntry(entry)) {                                            // :68
  // Deliberately skipped: grading_system / grading_computation (no table
  // example), weekly reference cells (plain text), all other prose fields.   // :69-70
  result[key] = normalizeRubricTableAlignment(ensureTableWrappers(result[key])); // :75
  continue;
}
if (isBooksShapedReferenceEntry(entry)) {                                     // :78
  result[key] = canonicalizePlainTextReferences(result[key]);                 // :81
}
```

**Answer: `grading_system` / `grading_computation` match NEITHER branch.** Reasons: (i) their names contain neither `rubric|assessment_measures` nor `reference|bibliograph`; (ii) their template examples carry no `<table>` and no `|`; (iii) `grading_system` is a loop (array value), so `:67` skips it even if a detector matched. The skip is intentional and documented at `:69-70`.

Same gate is reused at three write call sites: segment `clearUnverifiableReferencesOnOutage` (`:535`), chunked `generate-chunked.js:1088`, bounded-ops `ai.service.js:370` → `normalizeOperationGroupsFormatting` (`reference-postprocess.js:99-146`). The ops adapter only inspects `payload.value` strings or `{ text }` whole-cell rich values (`:114-117`), **not** loop-row objects like `{ criteria: "…" }`, so loop sub-cells are also skipped.

### 2. `reference-html.js` — are the rubric helpers applied outside the detected branch?

- `centerRubricTitleParagraphs` — defined `:278-322`; its **only** call is `:368` inside `normalizeRubricTableAlignment`.
- `normalizeRubricTableAlignment` — defined `:324-369`; **only** production callers are `reference-postprocess.js:75` (rubric branch) and `:123` (ops path, itself gated by `isRubricBearingEntry` at `:119`). Other hits are tests only.
- `ensureTableWrappers` — imported here at `:20` (re-export at `:386`) but **is** applied outside the rubric branch: `syllabus.service.js:48` (read) and `html-parse.js:295` (export). Those call sites use only the wrapper util; **no centering**.

**Answer: centering is confined to the rubric branch. Wrappers are not — they are applied generically at read/export.**

### 3. Read-time — `backend/src/modules/syllabus/syllabus.service.js:44-59`, called once at `:705`

```js
function normalizeContentsTableWrappers(contents) {
  if (!contents || typeof contents !== "object") return contents;
  const visit = (value) => {
    if (typeof value === "string") {
      return /<(thead|tbody|tfoot|tr)\b/i.test(value) ? ensureTableWrappers(value) : value; // :48
    }
    if (Array.isArray(value)) return value.map(visit);                                      // :50
    if (value && typeof value === "object") { for (const key of Object.keys(copy)) copy[key] = visit(copy[key]); } // :51-55
```

Scope: **all string leaves, recursively through arrays/objects** — so a `grading_system` loop's `criteria` string is visited too. It **only wraps** orphan table sections; it never calls `normalizeRubricTableAlignment` or `centerRubricTitleParagraphs`, so it centers nothing.

### 4. Export — `backend/src/modules/templates/builder/html-parse.js:295`

```js
const clean = ensureTableWrappers(String(html)).replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
```

Applied to **any** input string (unconditional), so any field's orphan `<thead>/<tbody>/<tr>` gets a real `<table>` wrapper before DOCX/PDF parsing. `ensureTableWrappers` itself is a no-op unless `/(thead|tbody|tfoot|tr)/` matches (`shared/utils/table-wrappers.js:65-67`). **No centering** anywhere in this path.

### 5. Preview — no normalization

- `frontend/src/modules/syllabus/utils/mappers/ai-proposal-review.ts:141-149`: standard/legacy shapes are "byte-identical pass-through"; ops values are reproduced into current HTML (`:79-107`). No wrapper repair.
- `frontend/src/modules/syllabus/components/editor/rich-text-ai-diff.tsx:42`: `const root = parseFragment(suggested);` — the stored proposal HTML is parsed **as-is**, with no `ensureTableWrappers`. Orphan `<thead>/<tbody>/<tr>` outside a `<table>` are dropped by parse5's HTML tree construction, exactly like the browser (the pre-§54 IT 101 collapse). Real `<table>` fragments render as a grid (CSS at `:76`).
- `rich-text-ai-diff.test.tsx:81-94` confirms centering survives only because the stored bytes already carry `style="text-align:center"` (`serializeOuter`), not because the preview centers anything.

### Truth table

| Layer | `grading_system` (loop, `criteria` cell) | `grading_computation` (string) | Wrappers | Centering |
|---|---|---|---|---|
| **Write – segment/chunked** | No: array value skipped at `:67`; detector wouldn't match anyway | No: neither detector matches (`:68`,`:78`); "Deliberately skipped" `:69-70` | **No** | **No** |
| **Write – bounded ops** | No: `:114-117` handles only string/`{text}`, not `{criteria}` row objects | No: not rubric-bearing | **No** | **No** |
| **Read (GET draft)** | Yes if cell has orphan sections (`:48`, recursion `:50-55`) | Yes if cell has orphan sections | **Yes (conditional)** | **No** |
| **Export (DOCX/PDF)** | Yes, any input string (`:295`) | Yes, any input string | **Yes (conditional)** | **No** |
| **Preview (proposal)** | No: pass-through + `parseFragment(suggested)` `:42` | No | **No** | **No** |

## Step 2 — Existing data (SELECT-only)

`cmwhd5bsz0000nysekudhr3ec` (the §59-§64 archived TEST fixture) and template `cmw3bfkv70003d7seat5iemp1`; the other two IDs cited in comments are not present as rows in this clone.

| Field | Type / length | `<table>` | `<thead>` | `<tbody>` | `<th>` | `<td>` | `text-align:center` |
|---|---|---|---|---|---|---|---|
| `grading_system` | array (4 row objects), 651 chars | 0 | 0 | 0 | 0 | 0 | 4 (inside `<p style="text-align:center">40%</p>` etc. in `percentage` cells, not table cells) |
| `grading_computation` | string, 522 chars | 0 | 0 | 0 | 0 | 0 | 0 |

Stored `grading_system` rows: `<p style="text-align:left…"><strong>Class Standing</strong></p>` + `<p style="text-align:center">40%</p>`, etc. Stored `grading_computation`: `<p><strong>COMPUTATION FOR …</strong></p><p>Midterm Grade (MG) = …</p>…` — pure paragraphs.

Template example confirms the detectors: `grading_computation` example is `<p><strong>COMPUTATION FOR FINAL MIDTERM GRADE</strong></p>…` (no table/`|`); `grading_system` loop example is empty. **No evidence of model-emitted tables in existing grading-field data.**

## Step 3 — Live proof (TEST fixture only, proposal-only)

Editable TEST draft `cmwox7n08000hlasezq433nj4` (creator `usr_qa_instructor`, IT 101, same template, status DRAFT / not archived). User drafts untouched. Full payloads/jobs in `R1-payload.json`, `R1-job.json`, `R2-payload.json`, `R2-job.json`.

**Run 1** — target `grading_computation`, instruction: "Generate the grading system as a table showing each component, its weight, and a short description."
Result: terminal `failed`, `reasonCode=UNSUPPORTED_OPERATION`, **no proposal, no model call**. Verbatim error and event:
> "One of the selected sections is managed or AI editing is disabled. Select editable content."

Cause (read-only): template entry has `valueSource:"grading"`, `locked:true`, `aiConfig.enabled:false`; `ai-template-schema.js:139-145` puts `"grading"` in `NEVER_AI_SOURCES`. This field can never receive model HTML via this path.

**Run 2** — target `grading_system` loop, instruction: "Present the grading system in a rubric-style table with headers and numeric weights. Show each component, its weight, and a short description in table cells."
Result: terminal `done`, proposal `prop_ccee352de9256742b8005f50`, 1 group (`REGENERATE`, `targetSection=grading_system`, authorization `section_rows` with only `criteria` writable — `percentage` is locked). DB SELECT of `syllabus_ai_update.groups` matches the job result.

Stored proposal counts (all four `criteria` cells joined):

| `<table>` | `<thead>` | `<tbody>` | `<th>` | `<td>` | `text-align:center` | `<p>` | `<strong>` | bold title before table |
|---|---|---|---|---|---|---|---|---|
| 0 | 0 | 0 | 0 | 0 | 0 | 4 | 4 | false |

The model ignored the table instruction and emitted only `<p><strong>Class Standing</strong> (…)</p>`-style paragraphs. **No orphan table was produced, so no gap was exercised live.**

**Preview (Playwright, non-mutating):** `preview-grading.png` + `preview-report.json`. Opened `?mode=edit`, Review 1 → Review sections → `sec-vars-viii-grading-system`; captured the section diff. `tableCount: 0`, no console errors, no Accept/Reject/Apply/dismiss clicked. The suggested cells render as paragraphs in row diffs, matching the stored HTML. Because no table was emitted, the "orphan fragment collapses in preview" case remains a **code-truth** finding (`parseFragment(suggested)` at `rich-text-ai-diff.tsx:42`), not a live-observed one.

## Verdict: **PARTIAL** (claim true at write layer only; not a live defect)

- The literal claim is **correct for the write path**: `grading_system`/`grading_computation` are deliberately excluded from the rubric/reference detectors (`reference-postprocess.js:69-70`), and loop sub-cells are skipped by the ops adapter (`:114-117`). Write-side wrappers and centering: **no**.
- But "really not normalized at all" is **overstated**: read (`syllabus.service.js:48`) and export (`html-parse.js:295`) apply `ensureTableWrappers` generically, including grading fields. Wrappers **do** exist there; centering does not.
- No live or historical evidence that the model emits tables in these fields (0 tables in fixtures; 0 tables after two explicit table instructions). One field is hard-locked from AI entirely; the other exposes only a `criteria` text cell.
- **Severity: LOW / latent.** A user-visible failure requires the model to emit orphan `<thead>/<tbody>/<tr>` inside a grading cell, which was not observed. Preview would collapse such a fragment (code), but read/export would repair it.

### Minimal fix direction (design only, NOT applied)

1. Do **not** widen `isRubricBearingEntry` for `grading_computation`: it is `locked`, `aiConfig.enabled:false`, and in `NEVER_AI_SOURCES` — that would be dead code.
2. If hardening `grading_system` loop cells, add a loop-row adapter in `normalizeOperationGroupsFormatting` (`reference-postprocess.js:107-128`) that iterates `changes.values[]` objects and applies `ensureTableWrappers` + `normalizeRubricTableAlignment` to each string sub-cell (`criteria`), mirroring the existing `{text}` whole-cell branch. This is the only place a grading-field table could be generated.
3. Keep title centering **write-side only** (current design `reference-html.js:226-243`) so stored bytes stay the single source of truth; apply it inside the same loop-cell adapter only if a centered grading-table title is actually wanted.
4. Preview repair (`ensureTableWrappers` before `parseFragment(suggested)` in `rich-text-ai-diff.tsx:42`) is YAGNI unless an orphan grading fragment is actually observed; read/export already cover the persisted draft.

## Artifacts

`/tmp/opencode/grading-proof/`: `refresh-login.mjs`, `cookies.txt`, `draft-before.json`, `instruction-r1.txt`, `instruction-r2.txt`, `run-job.mjs`, `R1-payload.json`, `R1-submit.json`, `R1-job.json`, `R2-payload.json`, `R2-submit.json`, `R2-job.json`, `preview-probe.mjs`, `preview-report.json`, `preview-grading.png`, `RESULTS.md`. Copied to `test-records/grading-proof/`.
