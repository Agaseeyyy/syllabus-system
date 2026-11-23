# SDG-only topic review diff — fix report (2026-11-23)

## Exact cause

- The review cell renderer `frontend/src/modules/syllabus/components/editor/section-ai-diff-parts.tsx`
  (`AiFieldDiff`) decided `hasChanges` with `comparableAiFieldContent(current, suggested)` and,
  for ANY difference, rendered `DiffRowBlock tone="current"` (destructive, `line-through`) plus
  `DiffRowBlock tone="suggested"`.
- For the user's SDG run the backend returns `suggestion = resolvedTopicContents`
  (`backend/src/modules/ai/ai.service.js:424-435,476-482`): the candidate learning-plan rows
  after `resolveTopicSdgs` appended
  `<p data-sdg-focus="true"><strong>SDG Focus:</strong><br>…</p>`. The proposal's
  `changes.values[].value.text` is unchanged cell text; `sdgIds` is private metadata.
- Therefore the only per-cell difference was the rendered footer, but the renderer struck
  through the whole current topic. The user reasonably read that as "the text was changed".

## Diff (presentation-only)

`frontend/src/modules/syllabus/components/editor/section-ai-diff-parts.tsx`
- Added `extractMarkedSdgFooter(value)` using shared `hasMarkedSdgAnnotation` +
  parse5 to return the serialized `data-sdg-focus` element(s), kept in a fragment
  wrapper so the `data-sdg-focus` attribute survives `serialize()`.
- `AiFieldDiff` computes `currentCore = removeMarkedSdgAnnotation(current)`,
  `suggestedCore = removeMarkedSdgAnnotation(suggested)`; an SDG-only change is
  `hasMarkedSdgAnnotation(suggested) && coreUnchanged && currentFooter !== suggestedFooter`.
  It then renders:
  - neutral `Topic text unchanged` block (no destructive tone / no line-through),
  - success-tone `SDG focus added` (or `SDG focus updated` when the current cell already
    had a footer) containing **only** the extracted footer via `FieldText`,
  - the same Accept field / Reject field buttons and reviewed states.
- `DiffRowBlock` gained `tone="neutral"` and an optional `label` override. Defaults for
  `current`/`suggested` are unchanged, so the general diff is byte-for-byte unchanged.
- No backend, proposal-data, `ai_config`, or migration change. The suggested/apply value
  is never stripped; this is display-only.

`frontend/test/ai-field-diff.test.tsx`
- +5 tests: added footer (neutral + label + no line-through + buttons), reword + footer
  (normal Current/Suggested), changed footer (`SDG focus updated`), equal core+footer
  (no diff), non-SDG change (normal diff). Added `afterEach(cleanup)`.

## Tests / gates

- Pre-change baseline: `1 failed | 287 passed (288)`, tsc exit 0 (see `baseline.md`).
- Post-change full vitest: **`1 failed | 292 passed (293)`** — same single pre-existing
  failure `topic-sdgs.test.tsx > Selections preselects SDGs…`, zero new failures, +5 passing.
- Focused files: `ai-field-diff.test.tsx`, `ai-operation-review.test.tsx`,
  `ai-copilot-coverage.test.tsx` → **27/27 passed**.
- `npx tsc --noEmit` → exit **0**.
- `npx eslint src/modules/syllabus/components/editor/section-ai-diff-parts.tsx test/ai-field-diff.test.tsx`
  → exit **0**.

## Live verification (read-only on the user's draft)

- Login via the dev Instructor account worked. Draft `cmwryejfv000190sew6arcwh3`,
  V. LEARNING PLAN, Focus Card view, SAM panel opened. No accept/reject/apply was clicked;
  no draft content was saved or changed.
- `:3000` is served from the separate parent `main` checkout
  (`/home/agaseeyyy/Documents/projects/personal/syllabus-system`), not this feature checkout,
  so a temporary isolated dev server on `:3001` from this checkout was used for controlled
  before/after captures.
- The proposal `prop_b842aa7077e018278a6ec674` **expired during verification**
  (`expiresAt` 03:12:59 UTC; the "before" capture at ~03:12 UTC succeeded, later reloads
  returned no pending proposals). No TTL/DB change was made.
- "Before" (`before.png`, `before-focus.png`): exact user symptom reproduced from the real
  proposal — red strikethrough `CURRENT` with unchanged topic text, green `SUGGESTED`
  with the same text plus `SDG Focus`, per-cell `Accept edit / Reject edit` visible.
- "After" (`after.png`, `after-focus.png`): the same UI state with the fixed component —
  neutral `TOPIC TEXT UNCHANGED` block, green `SDG FOCUS ADDED` block containing only the
  footer, no `line-through` anywhere, `Accept edit / Reject edit` (1 each), `Accept section /
  Reject section` (1 each) still present.
- Final DOM counts (after): `Current 0, Suggested 0, Topic text unchanged 1, SDG focus added 1,
  lineThrough 0, data-sdg-focus 1, Accept edit 1, Reject edit 1, Accept section 1, Reject section 1`.
- Because the real proposal expired, the "after" capture used a **client-side only** canned
  proposal carrying the real eight value texts and real operation row IDs/field, plus a
  temporary client-only preview footer injection emulating the generation-session server
  `suggestion`. These temporary local edits were reverted before commit; no server, DB,
  proposal, or draft data was written. Repro artifacts: `capture.mjs`,
  `fetch-pending-proposals.CANNED.ts`.

## Rollback

Revert the single code commit; the docs/evidence commit may stay.
