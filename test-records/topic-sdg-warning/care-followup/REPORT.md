# §88 follow-up — exclude CARE-week rows from the topic-SDG warning count

Frontend-only, one revertible code commit:
`c55d1831b696f6796cec3c9a2e9b12b43a29577a`
`fix(ai): exclude CARE-week text rows from topic SDG warning count`.

## Problem (verified)

The real ITA 315 clone `cmws3nac900033wse4p5q2yqk` has 10 learning-plan rows.
Two of them (`time_frame` `Week 10` / `Week 19`) carry the CARE marker in the
topic cell as `<p><strong>CARE WEEK</strong></p>` and have **no** `row_type`.
`topicSdgStats` skipped only `row.row_type === "care_week"`, so those two rows
were counted as topics. The SDG pipeline correctly leaves their `_sdgIds` as
`"[]"`, so after "Map SDGs" the card stayed as a permanent false positive:
`Topic SDGs are incomplete` / `2 of 10 topics have no SDG mapped.`

Evidence: parent `REPORT.md` V3 and `clone-v4-unmapped.json` / `clone-final.json`.
A dump of the clone's learning plan confirms 2 CARE rows with `row_type=undefined`
and `_sdgIds="[]"` in both the unmapped and mapped states.

## Diff (verbatim `code-diff.patch`)

| File | Change |
| --- | --- |
| `frontend/src/modules/syllabus/utils/schedule-coverage.ts` | New exported `isCareWeekText(value: unknown): boolean` = `CARE_PATTERN.test(plainText(value))`, reusing the existing `/\bcare\s*week\b/i` marker and `plainText`. No existing behavior changed. |
| `frontend/src/modules/syllabus/utils/copilot-warnings.ts` | Import the helper; in `topicSdgStats`, skip a row when `isCareWeekText(rawTopic)` OR blank topic text, in addition to the existing `row_type === "care_week"` check. Doc comment updated. |
| `frontend/test/copilot-warnings.test.ts` | +5 focused cases (see below). |

No change to card copy, action instruction, ordering, id, backend, pipeline,
planner, `ai_config`, or migrations.

### Rule rationale

The app already treats CARE-week cells with `CARE_PATTERN` in
`schedule-coverage.ts`. Reusing that exact pattern via a shared helper keeps one
definition of the marker for both schedule coverage and the SDG warning. The
skip is on the **topic field's plain text**, so:
- `<p><strong>CARE WEEK</strong></p>` → `CARE WEEK` → skipped;
- `CARE WEEK Academic consultation` → skipped (documented behavior: any topic
  cell that declares `CARE WEEK` is non-instructional);
- `Continuity of care planning` / `Weekly seminar schedule` → **not** skipped
  (the marker requires adjacent `care week` with word boundaries, so mentioning
  "care" or "week" separately does not qualify).

`row_type: "care_week"` remains a first-class skip path.

## Tests / gates (exact counts)

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | exit 0 (`tsc.log`, empty) |
| Full `npx vitest run` — pre-change baseline | **1 failed / 282 passed (283)**, 47 files (`baseline-vitest.log`) |
| Full `npx vitest run` — after change | **1 failed / 287 passed (288)**, 47 files (`after-vitest.log`) |
| New failures vs baseline | **0** (same single failure, identical name) |
| Net new passing tests | **+5** |
| Pre-existing failure | `test/topic-sdgs.test.tsx > Selections preselects SDGs from the current mapped course header despite empty stored choices` |
| Focused `test/copilot-warnings.test.ts` | **17/17 pass** (`focused-vitest.log`) |
| ESLint on the 3 changed files | exit 0 (`eslint.log`, empty) |
| No backend tests run | no backend change |

New cases: CARE-marked content row excluded (2 topics counted, not 3);
`row_type: "care_week"` still skipped; `CARE WEEK Academic consultation` skipped;
no warning when only CARE rows remain empty; "care"/"week" separately are not
skipped. Pre-existing cases (all-unmapped, partial, footer-mapped, null field,
order, blank rows) remain green.

## Live/state evidence (clone only)

No browser proof is claimed: no session cookies were available and `:3000`
serves the parent main checkout, so a browser check would need a separate dev
server. Instead the real clone JSON was replayed through `computeCopilotWarnings`
(`state-replay.test.ts.txt`, `live-replay-vitest.log`, 2/2 pass) against the
unchanged artifacts in `../`:

- **State A** (`clone-v4-unmapped.json`, all `_sdgIds="[]"`):
  `state-a-computed.json` →
  `No topic SDGs mapped` / `8 topics across 1 section have no SDG mapped.`
  **8, not 10** — the two CARE-week rows are excluded.
- **State B** (`clone-final.json`, 8 mapped rows, 2 CARE rows still `"[]"`):
  `state-b-computed.json` → `[]`, i.e. the `topic_sdgs` card is **gone**, not
  `Topic SDGs are incomplete` / `2 of 10 ...`.

`termWeeks: 19` (matching the parent V1-V5 run). The real mapped JSON is the
previously applied SDG proposal state, so no new proposal was applied to any
clone for this follow-up.

## Deploy

- Code commit `c55d1831`; parent local `main` fast-forwarded from `739ebbdd`
  before push; pushes `739ebbdd..c55d1831` to both `main` and
  `feature/user-book-selection`. No force push, no `ai_config`, no migration.
- All five refs verified equal to `c55d1831b696f6796cec3c9a2e9b12b43a29577a`:
  feature worktree, parent local `main`, `Agaseeyyy/main`,
  `Agaseeyyy/feature/user-book-selection`, VPS HEAD (branch `main`, tracked tree
  clean).
- VPS: pm2 `syllabus-system` id 3 ONLINE;
  `GET /api/v1/book-lookup/healthz` = 200; `GET :3000` = 200. CI/CD performed the
  fetch/reset, build and pm2 restart on the `main` push.
  (Note: the first probe used `/api/health`, which returns 401 because it is not
  a health route; the correct healthz route is `/api/v1/book-lookup/healthz`.)

## Rollback

`git revert c55d1831b696f6796cec3c9a2e9b12b43a29577a` on `main` and fast-forward
the other refs (automatic CI/CD redeploys). No backend state or data migration
to undo; docs-only evidence commits may stay.

## Caveats

- The marker is text-based and case-insensitive: any topic cell containing
  `care week` is treated as non-instructional, including a real instruction that
  happens to contain that exact phrase. This is the requested generic rule.
- No browser screenshot for this follow-up; evidence is the state replay on the
  real clone JSON plus the unit test, as permitted.
- Pre-existing unrelated dirty/untracked files in both worktrees were left
  untouched.
