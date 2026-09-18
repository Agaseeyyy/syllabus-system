# Template Rich-Text Format Inheritance — Architecture

## Goal

When a PC/Dean Staff locks a field in a template, the locked content should
**inherit the DOCX's own formatting** — bold `PO1:` prefixes, justified body
text, superscripts, etc. — so the rich text editor shows exactly what the
template renders, instead of a plain-text copy.

Scope of inheritance:

- **Locked fields** (variables + loop fields): full run-level formatting
  (bold/italic/underline/strike/super/subscript) **and** paragraph alignment,
  carried as HTML so the rich text editor renders the template verbatim.
- **Editable (AI/user) fields**: no carried HTML at all. Their value stays
  plain text because the content differs per course. Paragraph alignment for
  these is **not** an analysis concern: `script-runtime.js` reads
  `GetJc()` from the template DOCX at compile time and applies it to every
  rebuilt paragraph, so an editable field already renders with the template's
  justification without carrying a wrapper in stored data.

## Feasibility (proven against the sample DOCX)

The ONLYOFFICE DocumentBuilder API exposes everything we need. Probed
`IT-4113-Capstone-Project_new-format (1).docx`:

- `paragraph.GetJc()` → `"center"` / `"both"` (justified) / `"left"` / `"right"`
- `run.GetBold()` → `true` / `false`
- `run.GetVertAlign()` → `"superscript"` / `"subscript"` / `"baseline"`
- Table cell `PO1: Understand best practices...` → paragraph `jc: "both"`,
  run `PO1:` `bold: true`, description run plain — exactly the screenshot.
- Run-level methods are present and callable: `GetBold`, `GetItalic`,
  `GetUnderline`, `GetStrikeout`, `GetVertAlign`.

So this is a **plumbing** task, not a research task. Every formatting property
we need is already reachable.

## Data flow (target)

```
DOCX
  │
  ▼
extractSemanticStructure  ── adds `runs[]` + `align` to each paragraph/cell
  │                           (semantic-extractor.js, docbuilder script)
  ▼
analyzeTemplateStructure  ── LLM emits lockedFields {name, value}
  │                           (analysis/prompt.js)
  ▼
carryOverLocksAndSavedValues / enrich  ── attaches the formatting payload
  │                                        to matched locked values
  ▼
Template.structure + Template.lockedFields  (Json columns)
  │
  ▼  (get-template-structure.action.ts)
Frontend  systemValue → isHtml(value)? RichTextEditor : Textarea
  │     (structure-config-locked-fields.tsx)
  ▼
TipTap HTML  <strong>PO1:</strong> Understand...   <p style="text-align:justify">
  │
  ▼
HTML → runs  (builder/html-parse.js: parseHtmlToRuns) — ALREADY supports
              bold/italic/underline/strike/super/subscript
```

The **render side already works**: `parseHtmlToRuns` already converts
`<strong>/<b>/<em>/<i>/<u>/<s>/<sup>/<sub>` into formatting runs for the
DocumentBuilder. The gap is purely on the **extraction side** — nothing today
reads the DOCX's formatting, so the locked value is stored as plain text.

## Layered design

```
┌──────────────────────────────────────────────────────────────────┐
│ Layer 4  Persist        Template.lockedFields (Json)             │
│          { field: "<strong>PO1:</strong> ..." }                  │
├──────────────────────────────────────────────────────────────────┤
│ Layer 3  Shape          runs → HTML converter (pure)             │
│          bold/italic/underline/strike/super/sub + text-align     │
├──────────────────────────────────────────────────────────────────┤
│ Layer 2  Carry          analysis carry-over + enrich attach the  │
│          formatting payload to the matched locked value          │
├──────────────────────────────────────────────────────────────────┤
│ Layer 1  Extract        docbuilder script emits runs[] + align   │
│          (semantic-extractor.js, paragraph + table-cell paths)   │
└──────────────────────────────────────────────────────────────────┘
```

### Layer 1 — Extract (`docx/semantic-extractor.js`)

The docbuilder script currently pushes plain `text` / `fullText`. Extend it to
also emit, per paragraph and per table-cell paragraph:

- `align` — from `GetJc()` (already probed; returns `"both"`, `"center"`, …)
- `runs` — array of `{ text, bold, italic, underline, strikeout, vertAlign }`
  from `GetBold()` / `GetItalic()` / `GetUnderline()` / `GetStrikeout()` /
  `GetVertAlign()`

Apply to **both** the body-paragraph path and the table-cell path, so loop
fields (the PO table) get it too.

Node-side: the run payload needs bounding, but the caps must sit above real
templates. `RUN_MAX = 24` runs/paragraph and `RUN_TEXT_MAX = 400` chars cover
the observed maxima (15 runs, 256 chars on the sample). The previous 12 x 80
caps silently truncated 197 of 1186 runs, cutting locked values mid-sentence.

### Layer 2 — Carry (`analysis/enrich/sections.js` + `run-format-attach.js`)

The attach points are the two hydration phases of `enrichClassification`, not
the carry-over service. Both run on the LLM classification, in phase 4:

- **`hydrateLoopDefaults`** materializes each loop's rows from its template
  table via `mapLoopExampleRows`. A **locked** field's cell value is built by
  `cellFormatHtml` → `paragraphToHtml` (runs + align as HTML) and falls back
  to the plain cell text when the block carries no `runs`. An **unlocked**
  field keeps its plain cell text: every downstream consumer
  (`buildLockedFields` at compile, `applyStoredDefaultsToContents` at import,
  and the configure UI's `visibleFields.filter(f => f.locked)`) drops unlocked
  columns, so HTML there would be inert dead data.
- **`hydrateVariableExampleContent`** takes a locked branch: if the variable
  already has a value (LLM-set or carried over), it is left alone; otherwise
  `variableFormatHtml` resolves `source.blockId` to a paragraph or a table
  cell (`rowIndex`/`cellIndex`) and stores the HTML as `variable.value`.

`loop.exampleRows` is stripped of tags (`stripHtmlRows`) so the generation
prompt sees plain text; the formatted copy lives only in `lockedFields`.

**Alignment for editable fields** is deliberately *not* done here. The
DocumentBuilder runtime (`builder/script-runtime.js:232`) reads `GetJc()` off
the template's own paragraph and re-applies it to every rebuilt paragraph, so
justification is inherited at compile time without storing HTML.

### Layer 3 — Shape (pure converter, new small module)

One pure function, no DOCX/docbuilder dependency:

```js
runsToHtml(runs, { align }) -> "<strong>PO1:</strong> Understand... "
```

Maps to exactly the tags `parseHtmlToRuns` already parses, so the round-trip is
symmetric. `align` maps `"both"→justify`, `"center"→center`, `"right"→right`,
`"left"→left`; anything else is omitted.

### Layer 4 — Persist & render

No schema change. `Template.lockedFields` is already a `Json?` column and the
frontend already routes HTML values to the rich text editor via
`isHtml(systemValue)`. TipTap's `TextAlign` extension already handles
`text-align` on paragraphs.

## Files (by layer)

| Layer | File | Change |
|------|------|--------|
| 1 | `backend/src/modules/templates/docx/semantic-extractor.js` | emit `align` + `runs[]` (paragraph + cell paths); raised run caps to 24 x 400 |
| 3 | `backend/src/modules/templates/docx/run-format-html.js` | **new** pure `runsToHtml` + `alignToCss` converter |
| 2 | `backend/src/modules/templates/analysis/enrich/run-format-attach.js` | **new** `paragraphToHtml` (block/cell → HTML) |
| 2 | `backend/src/modules/templates/analysis/enrich/sections.js` | `variableFormatHtml`, `cellFormatHtml`, `stripHtmlRows`; locked branches in both hydration phases |
| — | `backend/tests/run-format.test.js` | **new** unit tests for `runsToHtml` / `parseHtmlToRuns` round trip |
| — | `backend/tests/run-format-inheritance.test.js` | **new** Layer 2 tests (locked vs editable, fallbacks, round trip) |

## Verification status

1. **Unit** — `runsToHtml` round-trips through `parseHtmlToRuns` losslessly
   (18 tests, `tests/run-format.test.js`).
2. **Layer 2** — 8 tests in `tests/run-format-inheritance.test.js`: locked
   cells gain bold + justify, unlocked cells stay plain, `exampleRows` stay
   tag-free, missing `cellFormats` falls back to text, existing LLM values are
   not overwritten, and the HTML round-trips back to runs.
3. **Extraction + attach on real data** — run against the sample DOCX
   (12 tables, 24-row PO table with `cellFormats`): `enrichClassification`
   yields `lockedFields` rows whose locked `outcome` cell is
   `<p style="text-align:justify"><strong>PO1:</strong> Understand…</p>` while
   the unlocked `indicator` cell stays plain text, and `exampleRows` carry no
   tags. Full suite: 131/132 pass (the one failure,
   `applies loop defaults by replacing the whole array`, is pre-existing and
   confirmed failing at HEAD; it exercises `import/mapper.js`, untouched here).
4. **Compile** — outstanding: generate a DOCX from a template carrying HTML
   locked fields and confirm the bold prefix and justification survive.

## Non-goals

- Font family / size / color inheritance (out of scope; editor doesn't expose them).
- Per-run formatting on editable fields — by design, content varies per course.
- New TipTap extensions — the supported set is fixed: bold, italic, underline,
  strikethrough, superscript, subscript, alignment.
