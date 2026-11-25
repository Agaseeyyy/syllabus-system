# §121 — stale citation bindings: ordering fix, receipts, convergence

Repo: `syllabus-system-book-selection` (feature `fix/concept-match-judge-tier`).
Clone DB: `syllabus_catalog_prod_clone_20261103`. Production `:5000` restarted from
`/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend`.
User drafts untouched; only clones (`sbfix_web3_clone_20261125`,
`sbfix_web3_clone2_20261125`) were written. Source hash before/after each clone:
`9e0cf0d3f158ff7891f92c4a62d362fc1d56f4dcce3a7cddafc017593ebb5b82` (unchanged).

## Phase 0 — ordering quote and the stale pair

Pre-fix ordering (converged line `445388f1`):

- Fill-empty kept topics are assembled **before** planning:
  `backend/src/modules/ai/ai.service.js:1788-1790` — `mapped = await mapDocumentSdgs(...)`;
  `result = mergeMissingGeneratedContent({ generated: mapped.contents, currentContents,
  structure, strategy: requestStrategy })`. `request-strategy.js:1294-1321` keeps a
  non-empty baseline cell (`!hasContent(row[field])` is false ⇒ no overwrite).
- The planner judges that `result`: `reference-postprocess.js:1005` `working =
  structuredClone(result)`; `:1084` `requirements = scheduledBlocks...?.requirements ??
  buildTopicRequirements(working[loop.name], columns)`; `:1113` `planWeeklyCitations(
  working[loop.name], columns, { requirements, ... })`; `:1265` `Object.assign(result, working)`.
  Single-call call site: `ai.service.js:1839` `planSectionReferenceCitations(result, ...)`.
  Chunked call site: `generate-chunked.js:950` `planSectionReferenceCitations(mergedResult, ...)`.
- **Defect:** the authoritative Week-1/standards topic rewrite ran *after* planning, in
  `fresh-generation-proposal.js:202` (pre-fix): `const week1 = enforceWeek1Orientation({
  suggestion, structure, courseDescription, instruction }); suggestion = week1.suggestion;`
  — `week1-orientation-guard.js:213-248` `repairRow` replaces `row[topicField]` with
  `rebuiltTopic`. Every mapping therefore kept `requirement.topicHash` from the
  *pre-rewrite* topic (`topic-citation-planner.js:2114-2124`). The §120
  "standards rewrite" caveat is this same ordering defect.

Verbatim stale pair from `prop_69e9c8464db95e44d200406e` (stored JSON,
`test-records/stale-binding-fix/prop_69e9c8464db95e44d200406e-groups.json`):

```
mapping.topics[0].text  = "Pre-Assessment"
mapping.topicHash       = 9893fc9b1239fed430b4e0bd
mapping.topicText       = "<p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1.15\"><span><strong>Course Overview and Pre-Assessment</strong></span></p>"
row.content_area        = "<p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1.15\"><span><strong>Course Overview and Pre-Assessment</strong></span></p><p><strong>Course Orientation</strong></p><ul><li>Institutional vision, mission, goals and objectives (VMG/VMGO)</li><li>Course overview and requirements</li><li>Grading system and classroom policies</li></ul><p style=\"text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1.15\"><span><strong>Course Overview and Pre-Assessment</strong></span></p>"
topicSnapshotHash(row.content_area) = 2a4a521a70247c86960b3495
```

The judged text (`topics[0].text = "Pre-Assessment"`, hash `9893fc…`) is absent from the
shipped row; the shipped row hash is `2a4a52…`. Honest scope note: in this particular
stored proposal the split is concentrated in the rewritten Week-1 row (rowIndex 0). The
other nine mappings are hash-equal to their shipped rows (`topicText === content_area`,
`topicHash === topicSnapshotHash(content_area)`); their `topics[0].text` is merely the
searchable/fallback projection of the same cell. The defect class is nevertheless the
one described in the handoff: any final-row topic text that differs from the judged
text leaves a stale binding.

## Phase 1 — treatment and anti-fabrication

- **Fill-missing with kept topics — option (a) already held:** `mergeMissingGeneratedContent`
  (`ai.service.js:1795`) restores kept baseline topics before `planSectionReferenceCitations`
  (`:1853`). No rebind was introduced: the planner never sees the discarded LLM re-draft.
- **Week-1 / standards rewrites — option (a):** the rewrite is now applied *before*
  planning. Single-call: `ai.service.js:1805` `enforceWeek1Orientation` on `result`,
  passed to the proposal builder as `week1` so it is not re-run. Chunked:
  `generate-chunked.js:911-916` (gated by `basePromptArgs.enforceWeek1BeforePlanning`,
  set at `ai.service.js:1633`) runs it before `buildScheduledBlocks`/planning.
  `fresh-generation-proposal.js:196-207` accepts the precomputed `week1`.
- **No silent rebind:** `topicHash`, `topics[i].hash/text` are still produced only by
  the planner from the rows it judges. A citation is never attached to text the judge
  never assessed; where support is absent the mapping ships with zero sources and an
  empty cell (see R3 row 0). §112 criteria, verdicts, caps, exclusivity, CARE, Week-17,
  §106, §118, §115 assume-context and §117 oracle are untouched.
- **Apply safety net:** `topic-citation-state.js:75-80` extends the §120 discriminator:
  `topicHash !== planned.topicHash && (topicHash === baseline hash || topicHash === the
  proposal's own stored row hash)` ⇒ the existing cascade reverts the cell, deletes
  `_referenceMapping`, withdraws the new bibliography line and reports `droppedCitations`.
  `proposalRows` comes from `ai-update-apply.service.js:445-450` (`pendingGroups[*].changes`).
  The 409 at `topic-citation-state.js:91` remains for a third text (neither proposal row
  nor baseline) and for every other existing guard.

Code commit: `7479400e` (`fix(ai): bind citations to final topic text and drop
internally stale proposals`) — 1 revertible code commit; 6 files, +210/−13.

## Phase 2 — tests

`backend/tests/ai-stale-binding-fix.test.js` (new, 6 deterministic tests): fill-missing
kept topics feed requirements; Week-1 rewrite precedes requirements; internally-stale
proposal drops with `droppedCitations` and no 409; stale proposal without `proposalRows`
still 409s; user third text still 409s with `proposalRows`; decline-cascade/full-accept
unchanged with `proposalRows`.

| Suite | Result |
|---|---|
| `ai-stale-binding-fix` + `ai-decline-citation-cascade` (§120) | 11/11 pass |
| `ai-update-endpoints-and-versioning` | 52 pass / 2 pre-existing fail |
| `ai-multibook-controller-contract`, `ai-multibook-partial-success` | 6, 5 pass |
| `syllabus-apply-stored-defaults` | 9 pass |
| `ai-topic-citation-contract` | 81 pass / 1 pre-existing fail |
| `ai-no-reviewable-changes-fix`, `ai-citation-unified-chain` | 14, 9 pass |
| `ai-week-gap-discovery` | 24 pass / 5 pre-existing fail |
| `ai-topic-evidence-evaluation`, `ai-scaled-citation-cap` | 26, 9 pass |
| `week1-orientation-guard` + `ai-week1-orientation-prompt` | 10/10 pass |

Baseline comparison was made by stashing only the five source files and re-running:
the same 8 failures exist at `445388f1` (2 endpoints, 1 topic-contract, 5 week-gap);
**zero new failures**. `npx eslint` on all changed files: exit 0.

## Phase 3 — live clone receipts (verbatim)

Source: ITEC 321 Web-3 (`cmwveegni0002o6sea3a81gol`), cloned read-only-safe.

**R1** — `sbfix_web3_clone_20261125`, `segment`, instruction "Fill every empty cell in
Course Outcomes and Learning Plan without changing existing content.", book lookup on:
`prop_3d99d6c39ce5327166c258ed`, 10 LP mappings, every `planned.topicHash` equals the
shipped row hash (row 0 `2a4a521a70247c86960b3495` — the rewritten topic, not `9893fc…`).
Apply accept-all: `200`, DB status `APPLIED`, no `droppedCitations`.

**R2** — immediately repeated the same fill-empty on the *same* clone after R1: job
terminal `no_changes` ("No additional references could be verified for the remaining
weeks; existing citations were preserved."), no proposal. Honest no-op: R1 had already
filled the citation cells, so there was no empty cell left for a second fill.

**R3** — the exact failing second-fill recipe on a fresh clone of the same post-run-1
source state (`sbfix_web3_clone2_20261125`, identical instruction/params):
`prop_0afe73ae3112a99576a22b18`, 10 LP mappings, `ALL_HASH_EQUAL=true`. Full verbatim
per-row hashes/citations: `R3-row-receipts.json`; condensed:

| row | rowId | planned = shipped hash | sources | shipped references cell |
|---|---|---|---|---|
| 0 | 7759e240… | 2a4a521a70247c86960b3495 | 0 | `""` |
| 1 | 9c7f5232… | 05932a83523fae38ddae0724 | 1 | Indo-continental Academic Publishers… |
| 2 | 37fbc87e… | 3524c41c866e6cffa7298ea6 | 1 | Indo-continental Academic Publishers… |
| 3 | 3c58cfca… | 57f3db4b40d93544803c28b3 | 3 | Alickovic / Butti / Deinum |
| 4 | 0262aec7… | 013b181457e74be63b2a514f | 1 | Donahoe, Lee… |
| 6 | 2a1f8bbf… | 4628143f57d2f953192206f7 | 2 | Alickovic… / Butti… |
| 7 | c63a8b7d… | cd7afeb7e0a4af7e2ab636ac | 1 | Alickovic, Alan… |
| 8 | a20ac961… | 25a9ea8e2f5edab0082c6cfb | 2 | Pettit / Pahayahay |
| 9 | ff123450… | a61305034cbe80e4c901cdf6 | 3 | Pettit / Powers / Duckett |
| 10 | 8d8dbd76… | fcac54ab3be5d3e95d1ab542 | 2 | Thompson / Haber |

Row 0 ships an empty references cell with **zero** claimed sources — no fabricated
binding. Accept-all: `200`, DB status `APPLIED`, `appliedGroupIds = ["group_1","group_2"]`,
receipt has no `droppedCitations`; no 409. Re-accept (R3-REAPPLY): `200` "AI update
already applied.", `contentChanged: false` — idempotent.

Live third-text control was not re-run (generation-run budget ≤3 exhausted); the
proposalRows-aware third-text 409 is covered deterministically by
`ai-stale-binding-fix.test.js` ("user-edited third text keeps the 409 even with
proposal rows present"), which passed.

## Deploy convergence

- Refs before: `Agaseeyyy/main = Agaseeyyy/fix/concept-match-judge-tier = 445388f1`
  (feature locally `a7747586`, FF'd to `445388f1` first).
- Code commit `7479400e`; parent local `main` was FF'd from `445388f1` (user work left
  untouched: modified `backend/scripts/audit-conflated-koha-rows.js` and all untracked
  files remain).
- Old PID `319686` killed via `lsof -iTCP:5000`; new PID `344413`, PPID 344279,
  cwd `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend`;
  `/proc/344413/fd/1` and `fd/2` → `/tmp/opencode/backend-main.log`.
- `CITATION_ASSUME_CONTEXT=true` present in `backend/.env:108` and in
  `/proc/344413/environ` (flag explicitly exported for the restart).
- `curl -i http://127.0.0.1:5000/api/v1/book-lookup/healthz` → `HTTP/1.1 200 OK`
  (`/api/healthz` is auth-gated 401 by design; the public healthz is `/api/v1/book-lookup/healthz`).

## Rollback

`git revert 7479400e` (then FF `Agaseeyyy/main` and restart production).

## Caveats

- The user-provided "all 10 rows stale" summary is not what the stored JSON shows:
  rowIndex 0 is the stale (rewritten Week-1) binding; the other nine are hash-equal.
- R2 was an honest no-op because R1 already filled the citations; R3 on a pristine
  post-run-1 clone is the faithful second-fill trace.
- `CITATION_ASSUME_CONTEXT=true` was on throughout; it was not changed by this fix.
