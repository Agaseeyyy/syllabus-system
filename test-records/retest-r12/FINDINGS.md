# Live investigation findings (2026-11-16)

Environment: branch `feature/user-book-selection`, clone DB
`syllabus_catalog_prod_clone_20261103`, HTTP API only. The provider was changed
mid-investigation by the user: early runs used `wb/deepseek-v4.1-flash-sg`
(relay), later runs used `mistral/deepseek-v4-1-flash-1017` (direct
`api.mistral.ai`). Results are not directly comparable across models.

## Flaw A — total_limit_exceeded base mismatch

**Code path confirmed.** `reference-postprocess.js:233` computes
`initialBibliographyCount` from the bibliography only; `:324` sets
`referenceLimit = min(15, initialBibliographyCount + requestedCount)`;
`topic-citation-planner.js:1160` counts `finalLines` from the combined source
registry (bibliography + weekly citations). With `countMode=add` and an explicit
count, the limit is derived from the smaller base.

**Deterministic reproduction (real planner, real selection):**
- 8 bibliography lines + 8 weekly citation lines = 16-line combined registry.
- `requestedCount=1`, `countMode=add` -> `referenceLimit = min(15, 8+1) = 9`.
- `bibliographyLines=16`, `additions=0`, `removals=0`, `finalLines=16`.
- Before fix: `16 > 9` -> `total_limit_exceeded` emitted (false positive; the
  rendered bibliography is 8 lines, well within the 15-entry cap).
- After fix: effective week-scope limit `max(9, 30) = 30`; `16 > 30` false.

**Live end-to-end:** not reproduced on the current fixtures. The saved weekly
citations are a subset of the bibliography (main: bib 8, union 8; sibling:
bib 14, weekly 0), so the combined registry never exceeds the derived limit in
the saved draft. A full-mode "regenerate the whole syllabus and add one
additional reference" run (`f1cff657fe5848d4c004e003`) hit an honest
clarification: "This request both rebuilds and adds to
suggested_additional_references, which cannot both hold." A full-mode "add one
additional reference ... to the syllabus" run
(`98db9c451b06e57a4974751e`) was narrowed to the bibliography and completed
`done` via the operations path (planner not reached).

**Fix:** `882521c7` adds `effectiveCitationLimit({ referenceLimit, weekScope })`
(week: `max(referenceLimit, 30)`; bibliography: `min(referenceLimit, 15)`) and
uses it in both `citation-selection.js` and the planner's gap check.
Regressions:
- `ai-citation-selection-refusals.test.js`: week-scope addition into a 16-line
  registry accepted; bibliography scope still refuses above 15.
- `ai-topic-citation-contract.test.js`: real `planSectionReferenceCitations`
  with `requestedCount=1`, 8-line bibliography, 16-line registry -> no
  `total_limit_exceeded`. Verified to fail before the fix
  (`referenceLimit=9`, `finalLines=16`) and pass after.

## Flaw B — instruction extraction variance

Measured with the real `resolveCitationRequest` + `generateOnce` seam (DB
ai_config loaded into env), 5 calls per instruction on the **old** model:

| Instruction | countMode | requestedCount | allowedSourceTags | Variance |
|---|---|---|---|---|
| Add the selected books to Weeks 5-6 of the Learning Plan. | null | null | CSPC_LIBRARY, OPEN_ALEX, OAPEN | 0/5 |
| Add the selected book and one additional reference to Week 4 of the Learning Plan. | add | 1 | CSPC_LIBRARY, OPEN_ALEX, OAPEN | 0/5 |
| Add the selected books to Week 4 of the Learning Plan. | add | null | CSPC_LIBRARY, OPEN_ALEX, OAPEN | 0/5 |

Routing classifier (`resolveRequestStrategy`), 2 calls per instruction, also 0
variance:
- "Regenerate the whole syllabus and add one additional reference..." ->
  `regenerate_full`, add.
- "Regenerate the Learning Plan and Suggested Additional References..." ->
  `regenerate_sections` (learning_plan), add.
- "Regenerate the Suggested Additional References and add one..." ->
  `operations`, add.

**Model dependence:** the same positive-path instruction parsed as
`countMode: null` on `wb/deepseek-v4.1-flash-sg`, but as `countMode: "add",
requestedCount: null` on `mistral/deepseek-v4-1-flash-1017`. Within a model the
extraction was stable; across models it is not. The earlier Weeks 5-6 variance
hypothesis is not supported by the within-model measurement, but the extraction
is not model-portable.

## New findings from the live matrix

### F1 — HTML-entity variant bypassed the exclusive weekly guard (fixed)

The model emitted `Routing &amp; Switching` where the prior cell used
`Routing & Switching`. `matchesFormattedCitation` normalized punctuation but
not entities, so the extra `amp` token broke identity resolution; the guard saw
`bookId: null` and rejected the selected, already-cited book as a new
unselected source. Trace: `offending[0].line` with `&amp;`, `bookId: null`,
`permitted` containing all three selected IDs.

**Fix:** `d8ca9f19` decodes `&amp;`/`&lt;`/`&gt;`/`&quot;`/`&#39;`/`&nbsp;`
before tag stripping and tokenization in `matchesFormattedCitation` (and in the
URL check). Regressions:
- `ai-operation-references.test.js`: escaped `&amp;` matches the same record;
  an invented extra token still fails.
- `ai-topic-citation-contract.test.js`: an HTML-escaped restyle of an existing
  selected weekly citation passes the exclusive guard. Verified to fail with
  the live guard message before the fix.

### F2 — Week label misread as a reference count (fixed)

`parseRequestedReferenceCount` matched "Week 5 references" as "5 references"
and applied the campus-minimum replacement policy to a cell-scoped replace:
"Library policy requires at least 6 verified CSPC references. A reference
replacement with 5 would not satisfy it..." This blocked a legitimate weekly
cell edit before the operation planner ran.

**Fix:** `7a50f9ed` adds a `(?<!weeks?\s)` lookbehind and a `(?<![\d]-)` range
guard. Regressions in `ai-reference-count.test.js`: "Week 5 references" and
"Weeks 5-6 references" parse as `null`; a real "Add 5 references" still parses.

### F3 — Provider compatibility: `thinking` field rejected (fixed)

The new direct Mistral provider rejects `thinking: { type: "disabled" }` with
HTTP 422 `extra_forbidden`; `reasoning_effort: "none"` is accepted. The app sent
`thinking` whenever thinking was off, so every structured call failed with
`[422]: Upstream error: 422` and surfaced as `INVALID_PLAN`.

**Fix:** `00e92828` sends `reasoning_effort: "none"` instead of the
DeepSeek-only `thinking` field. This is a provider-compatibility change, not a
book-selection change.

### F4 — Transport/provider cooldowns are not generation failures

The relay returned HTTP 429 with `retry-after: 39`,
`credentials_cooling: 5`, and `model_cooldown`; the app retried immediately and
gave up, producing `INVALID_PLAN` / "No output generated". Those runs are
transport failures, not plan or feature defects. The app does not honor
`Retry-After` for model cooldowns (not fixed; outside this feature).

### F5 — The positive path is not reliable across requests/models

The same single-book Weeks 5-6 instruction produced:
- old model, run 1: exclusive-guard false positive (entity variant);
- old model, run 2: exactness refusal;
- new model: `CONSTRAINT_VIOLATION` — "The selected book ... is already present
  in the Weeks 5-6 references cell, so no duplicate citation is added".
The last is an honest no-op: Packet Tracer is already cited there. The earlier
proven path succeeded when the cell state/model output differed.

## Flaw C matrix summary

See `MATRIX-RESULTS.md` for job ids, events, proposals, and diffs. Summary:

| Case | Verdict |
|---|---|
| C1 multiple books, exclusive ON | honest refusal (third book unsupported); entity false positive fixed |
| C2 exclusive OFF, auto/full | honest capacity refusal |
| C3 replace | false refusal fixed; remaining refusal honest |
| C4 remove | PASS (proposal `prop_fd5b0a681db80cb5619cd8d1`) |
| C5 multi-week | PASS (C9, Weeks 5-9) |
| C6 bibliography mode | bibliography-only scope PASS (`prop_13df08f3eca5294090e58d16`); true mode untested (single template) |
| C7 apply | PASS (applied C4 proposal; one cell; draft restored) |
| C8 web + book | honest refusal; no unverified web citation |
| C9 campus minimum, sibling | PASS for the weekly add (`prop_1faa6fc1dca86eeb896fc64f`); gaps reported honestly |

## What must not be claimed

- The feature is not complete or fully tested.
- The positive path is not reliable: it is demonstrated on one row pair that
  already cited the book, and the same instruction produced different honest
  refusals on other runs/models.
- The suite is not green (see the full-suite baseline).
- `total_limit_exceeded` is fixed at the code level (deterministic regression),
  but it was not reproduced live on these fixtures.
