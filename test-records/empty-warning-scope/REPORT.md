# §108 — Empty-cells warning: scoped action + scalar-variable count (2026-11-25)

## Base and evidence (not re-derived)

- Converged base **`f1078bf5`**: feature worktree `fix/empty-warning-all-sections` and parent checkout `/home/agaseeyyy/Documents/projects/personal/syllabus-system` (`main`) both verified there; `git ls-remote Agaseeyyy` showed `HEAD`, `main` and the feature branch all at `f1078bf5` before work.
- Frontend-only; backend `:5000` keeps running the parent checkout and is **not restarted**.
- Verified defects:
  1. Draft `cmwuwfhjm0001imsegpb8olj8`: clicking `Fill empty cells` sends `Fill every empty cell in Course Outcomes and Learning Plan without changing existing content.` in **Auto** scope (no selection). §85's Auto rule sees two routed keys and asks `section_choice` ("This request reads as a change to course_outcomes, learning_plan. Which section should SAM update?"). The warning button knows the target sections but sent only prose. §107 named both sections but did not carry their keys.
  2. `emptyCellStats` (since `b70d700a`) walks `structure.loops` only. Scalar variables `course_assessment_measures` and `continuous_quality_improvement_measures` (empty on that draft) were never counted; only the references variable was special-cased by its own warning. The count said "35 cells across 2 sections" while two more scalar sections were empty.

## Fix 1 — Warning action runs explicitly scoped (one revertible code commit `82707be4`)

- `frontend/src/modules/syllabus/types/ai.ts`:
  - `CopilotWarning.action` gains optional `sections?: string[]` (loop/variable `name`s), documented as the empty-fields scope.
  - `CopilotGenerateOptions` gains `includeKeys?: string[]` so the panel prop type matches what `useDraftSyllabusAi.runGenerate` already accepts.
- `frontend/src/modules/syllabus/utils/copilot-warnings.ts`: the **`empty_fields` action only** now carries `sections: empty.keys` (collected in template order alongside `labels`). Schedule (structured `schedule_fit`/`ignoreSelection`), topic-SDG and references actions are byte-unchanged; no other action reads `sections`.
- `frontend/src/modules/syllabus/components/ai-copilot/ai-copilot-panel.tsx` `handleWarningAction`: when `action.sections` is present it calls `onGenerateFullDraft(action.instruction, { includeKeys: action.sections })` and returns. Actions without `sections` keep the exact previous call (structured request + `ignoreSelection`, or `undefined`).
- Wiring verified, not assumed: `draft-syllabus-layout-assistant.tsx:72` passes `onGenerateFullDraft: ai.runGenerate` directly, so options pass through verbatim. In `use-draft-syllabus-ai.ts:297-314`, `scoped = runOptions?.includeKeys ? [...runOptions.includeKeys] : …`, `mode = "segment"`, and `auto` is false whenever `includeKeys.length > 0`. `includeKeys` is **not** filtered through `editableSectionIds` (same shape §85's `terminal-clarification.ts` reruns use: `includeKeys: routedKeys`/`[chosen.key]`). Backend segment schema accepts scalar variable keys (e.g. `notes`, `suggested_additional_references` in existing backend tests).
- **Auto clarification bypass:** the run is now a bounded multi-section segment over exactly the counted keys rather than an Auto-scoped whole-document prompt. §85's "multiple routed keys → ask `section_choice`" guard never fires because there is no Auto inference to route; all named sections are filled in one run. A single affected key is scoped the same way, which is also correct and removes Auto inference there too.

## Fix 2 — Count empty scalar variables (same code commit)

In `emptyCellStats`, after the loop walk, iterate `structure?.variables ?? []` in template order:

- skip `aiConfig?.enabled === false`;
- skip `semantic?.confirmed && semantic.role === "references"` (dedicated references warning, e.g. `suggested_additional_references`);
- skip when `!isAiEditableTemplateField(variable)` (TemplateField-shaped: locked, `show_`/`_` prefixes, non-user `valueSource`, `care_week_flag` binding, disabled `aiConfig`);
- skip when `plainText(contents?.[variable.name])` is non-empty;
- otherwise count **1 cell and 1 section**, label `variable.label ?? variable.name`, key `variable.name`, appended after loop labels.

`detail`, `instruction`, `firstLabel` and `sections` counts flow through the existing §107 `labels[]`/`describeSectionList` machinery. A filled variable is not counted. Schedule, references and topic-SDG warnings untouched (topic-SDG remains loop-only).

### Exact payloads

Live draft with **both** scalar sections empty (fixture: 7 + 28 loop cells plus two empty scalars):

- `detail`: `37 empty cells across 4 sections.`
- `instruction`: `Fill every empty cell in Course Outcomes, Learning Plan, Course Assessment Measures and 1 other section without changing existing content.` (§107 cap: three labels in prose; the fourth is summarised).
- `action.sections`: `["course_outcomes", "learning_plan", "course_assessment_measures", "continuous_quality_improvement_measures"]` — all four keys reach the bounded run even though only three are named in prose.
- Panel call: `onGenerateFullDraft(instruction, { includeKeys: sections })` — no `ignoreSelection`, no `structuredRequest`.

If the scalar sections are filled/ignored, the §107 case is unchanged: `35 empty cells across 2 sections.`, instruction names `Course Outcomes and Learning Plan`, `sections: ["course_outcomes", "learning_plan"]`.

## Gates (focused only)

- `npx vitest run test/copilot-warnings.test.ts test/ai-copilot-coverage.test.tsx` → **2 files, 34/34 passed** (26 + 8). Pre-existing 22 warning tests and 6 panel tests all stayed green; 6 new tests added (scalar count/label/skip cases, key order, single-key scope, multi-section action wiring). No existing expectation changed.
- `npx tsc --noEmit` → exit 0. `npx eslint` on all 5 changed files → exit 0.
- No full suite, no browser/live runs (defense-day scope). Unit proof only.

## Deploy / convergence

- Base checked: `git log --oneline -3` in both checkouts = `f1078bf5`; `git ls-remote Agaseeyyy` = `f1078bf5` for `HEAD`/`main`/feature before push.
- One revertible code+tests commit `82707be4`, then one docs commit. Feature branch fast-forwarded and `Agaseeyyy/main` fast-forwarded from `f1078bf5` to the docs tip. **No force push.**
- Parent checkout `main` merged (regular merge/FF from the same base; user commits preserved). Backend `:5000` **not restarted** (frontend-only). One health check: `GET /api/v1/book-lookup/healthz` → HTTP 200. CI/CD deploys main.
- No migration, no `ai_config` change, no user-draft writes or applies.

## Caveats

- No live browser replay of the draft; the live 7+28 + two-scalar case is mirrored as a fixture and verified at the action-wiring level.
- §107's three-label prose cap means a 4th affected section is summarised as "1 other section" in the instruction text; it is still present in `action.sections` and therefore in the bounded run.
- `topicSdgStats` retains its own single-label pattern (§107 residual); deliberately out of scope.
- The count treats each empty scalar as one cell. A scalar containing whitespace-only HTML is empty via `plainText`.

## Rollback

- `git revert 82707be4` restores the prose-only action and the loop-only count, and removes the new tests. Docs commits may stay. No backend/data rollback needed.
