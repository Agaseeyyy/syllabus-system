# §88 — "topic SDGs are not mapped" warning card

## Change

Frontend-only. One warning card in the existing SAM Assist carousel; no new
component, no backend, planner, judge, caps, schema, or migration changes.

- `frontend/src/modules/syllabus/types/ai.ts`: `CopilotWarning.id` now includes
  `"topic_sdgs"`.
- `frontend/src/modules/syllabus/utils/copilot-warnings.ts`: new
  `topicSdgStats(contents, structure)`, pushed after `empty_fields` and before
  `references`.
- `frontend/test/copilot-warnings.test.ts`, `frontend/test/ai-copilot-coverage.test.tsx`:
  seeded `_sdgIds` in the default fixture and added focused cases.

### Rule

For each `structure.loops` entry with `aiConfig?.enabled !== false`, resolve
`getTopicContentField(loop)` (confirmed `learning_plan` + confirmed, unique
`learning_content` field, `topicSdgFieldId !== null`). For each row, skip
`row.row_type === "care_week"` and blank topic text (`plainText`). A topic is
mapped when `readSdgIds(row._sdgIds).length > 0` **or** the raw topic HTML
contains the rendered footer `data-sdg-focus="true"` / `data-sdg-focus='true'`.

### Copy

| Case | Title | Detail | Action |
| --- | --- | --- | --- |
| `unmapped === total` | `No topic SDGs mapped` | `${unmapped} topic(s) across ${sections} section(s) ${has/have} no SDG mapped.` | `Map SDGs` |
| partial | `Topic SDGs are incomplete` | `${unmapped} of ${total} topics ${has/have} no SDG mapped.` | `Map SDGs` |

Action instruction: `Add applicable SDGs to every topic in the ${firstLabel} without changing the topic text.`
No structured `request`, so `handleWarningAction` calls `runGenerate(instruction)`
with no options and the existing Scope/Auto routing applies. `firstLabel` is the
loop label (live: `Learning Plan`), falling back to the loop name.

## Gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | exit 0 |
| Full `npx vitest run` (before change, baseline) | **1 failed / 275 passed (276)**, 47 files |
| Full `npx vitest run` (after change) | **1 failed / 282 passed (283)**, 47 files |
| New failures vs baseline | **0** |
| Pre-existing failure (unchanged, name identical in both logs) | `test/topic-sdgs.test.tsx > Selections preselects SDGs from the current mapped course header despite empty stored choices` |
| Net new passing tests | +7 |
| Focused `copilot-warnings` + `ai-copilot-coverage` | 17/17 pass |
| ESLint (4 changed files) | exit 0 |

Logs: `baseline-vitest.log`, `after-vitest.log` (also under `/tmp/opencode`).

## Live verification (browser, disposable clone only)

Clone `cmws3nac900033wse4p5q2yqk` (10 topic rows, all `_sdgIds === "[]"` before
the run; `topicSdgFieldId` confirmed). Backend `:5000`, DB
`syllabus_catalog_prod_clone_20261103`. No user draft was modified; proposals
were applied only to this clone, which was restored to fully-unmapped afterward
(`restore-result.json`).

**Important environment note:** the service on `:3000` serves the **parent
local main** checkout (`/home/agaseeyyy/Documents/projects/personal/syllabus-system`),
not this feature worktree. Live checks therefore used an isolated Next dev
server on `:3001` launched from this repo against the same backend/cookies.
No `:3000` process or file was changed before deploy.

### V1 — card appears

Screenshot `v1-panel.png`. Card in the Assist tab, reusing the existing
`TriangleAlert` surface:

- `No topic SDGs mapped`
- `10 topics across 1 section have no SDG mapped.`
- `Map SDGs` button, dismiss X.

No other warning was active, so the carousel counter was **not** shown (the
`visibleWarnings.length > 1` condition). Carousel ordering is covered by the
unit test: `schedule -> empty_fields -> topic_sdgs -> references`.

### V2 — "Map SDGs" runs the SDG-only pipeline

Screenshot `v2-running.png` (header `Generating...`, exact instruction shown:
`Add applicable SDGs to every topic in the Learning Plan without changing the topic text.`).

- Job `883d77c609e0d0a26c39a42a` — terminal `done`, no `reasonCode`, no
  `clarificationKind`, no error.
- Proposal `prop_fefd1d147778f80904e43ae4` — 1 group `group_1`, `REFINE`,
  `targetSection: learning_plan` (bounded).
- 8 `replace_text` operations, `findText: null`; every value payload contains
  `sdgIds: ["SDG4","SDG9","SDG11"]` with the original topic text echoed.
- `linkedUpdates: []`; no `full_mode_conflict`, no `INVALID_PLAN`.
- Reviewable: `Review sections` opened the Learning Plan with per-row Topic SDGs
  controls (`v3-review.png`).

Evidence: `v2-job.json`, `v2-network-log.json`, `v2-capture` output,
`v3-review.png`.

### V3 — apply to the clone

`Accept all (1)` returned 200 with toast `Applied and saved all suggestions.`
After reload (`v3-final.png`):

- `No topic SDGs mapped`: 0; `Topic SDGs are incomplete`: 1.
- Copy: `2 of 10 topics have no SDG mapped.`
- 8 topic rows received `["SDG4","SDG9","SDG11"]`; the 2 rows whose topic text
  is `CARE WEEK` kept `[]` (the pipeline never maps them).
- Topic HTML is byte-identical on **all 10 rows** once the server-rendered
  `data-sdg-focus="true"` footer is stripped (`v3-final-comparison.json`):
  the only HTML change is that footer, never the topic text.

The "incomplete" result is the documented allowed V3 outcome: those two CARE
rows carry the CARE marker in their text rather than `row_type: "care_week"`,
so per the specified rule they still count as unmapped topics.

### V4 — dismiss is local

Screenshots `v4-before-dismiss.png`, `v4-after-dismiss.png`, `v4-after-reload.png`.

| Step | Card count |
| --- | --- |
| Fresh unmapped clone | 1 |
| Click `Dismiss No topic SDGs mapped warning` (X) | 0 |
| Reload / remount | 1 |

Actual behavior: `dismissedWarnings` is component-local state in
`ai-copilot-panel.tsx`; nothing is persisted, so a reload re-shows the card.
`v4-result.json` records this. A cache-busting query was needed after the API
reset because Next dev served a stale RSC payload on a plain reload of the
same URL.

### V5 — mapped plan shows no card

No stored draft was 100% mapped (the mapped ones all leave 2 CARE rows empty),
so all 10 rows on the disposable clone were given `_sdgIds` via PATCH for this
regression check. Screenshot `v5-mapped-no-card.png`:

- `No topic SDGs mapped`: 0; `Topic SDGs are incomplete`: 0; `Map SDGs`: 0.
- Assist tab falls straight through to `Quick requests`.

## Artifacts

Scripts and raw evidence are in this directory: `v1-panel.png`,
`v1-panel-text.txt`, `v2-job.json`, `v2-running.png`, `v3-review.png`,
`v3-final.png`, `v3-final-comparison.json`, `v4-*.png`, `v4-result.json`,
`v5-mapped-no-card.png`, `v5-panel-text.txt`, `clone-before.json`,
`clone-final.json`, `restore-result.json`, plus the probe/verify scripts.
Session cookie files are deliberately not committed.

## §88 follow-up — CARE-week text rows

V3 above was correct for the original rule but left the two CARE-week **text**
rows (no `row_type`) counted as topics, so the card became a permanent false
positive after mapping. Follow-up code commit `c55d1831` reuses the existing
`CARE_PATTERN` via a new `isCareWeekText` helper and skips those rows. On the
same clone the unmapped card now reads **8 topics** (not 10), and the mapped
state shows **no card**. Full diff, gates, replay evidence and rollback:
`care-followup/REPORT.md`.

## Rollback

Revert the single code commit; no data migration or backend state to undo.
The handoff/deploy evidence commits are docs-only. For the follow-up, revert
`c55d1831` instead (see `care-followup/REPORT.md`).
