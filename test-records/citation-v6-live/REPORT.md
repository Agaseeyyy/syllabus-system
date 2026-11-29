# Citation v6 and section-choice live check

Repo: `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`
Branch: `fix/concept-match-judge-tier`
Deployed HEAD: `500683dd` (parent checkout and remote `main` also `500683dd`)
Backend: `http://127.0.0.1:5000`, started by the parent `node --watch` process.
Date: 2026-11-29 (Asia/Manila).

Source draft: `dae_p2_e2` (ITA 315, 13 LP rows / 13 outline rows). All generation
ran on disposable `qa-v6-*` DRAFT clones. No proposal was applied. The source
hash, `updatedAt`, row counts, and proposal count were unchanged; the cleanup
receipt is in `cleanup.json`.

---

## 1. Section-choice wording and labels

Clone: `qa-v6-choice-20261128201110` (full ITA 315 contents, not empty).
Instruction:

> Add GAD policy and Responsible Use of AI to Week 1 only. Do not change any other week.

Job: `8dc9525a39e2a993cae5e824` (terminal `failed`, `reasonCode: SECTION_CHOICE`).

The terminal card is now:

> Week 1 appears in the Learning Plan and the Course Outline. Which should I update?

Options, in recommendation order:

| Key | Label | Recommended |
|---|---|---|
| `learning_plan` | `Learning Plan only (outline can sync)` | yes |
| `course_outline` | `Course Outline only` | no |

This replaces the old `Week 1 exists in more than one section. Which did you mean?`
with generic section buttons. The rerun payload is unchanged: same instruction,
same books, `includeKeys: ["learning_plan"]` or `["course_outline"]`.

## 2. Fresh explicit plan

Clone: `qa-v6-fresh-20261128201110` (empty learning plan).
Instruction:

> Create the learning plan for this course. For Week 1, explicitly include GAD
> policy (Gender and Development) and Responsible Use of AI as topics. Add
> measurable outcomes for gender-responsive and inclusive research practices and
> for responsible AI use. Use a formal academic tone and concise topic phrasing.

The first full/Auto attempt was routed to multiple sections and returned a
different neutral clarification (`This request reads as a change to
learning_plan, course_outline, course_outcomes...`). That failed attempt is kept
in `fresh-full-auto-poll-failed.json`; it is classifier variance, not a Week 1
content failure. The resolved run used the same bounded Learning Plan scope the
UI sends after a section choice: `mode:"segment"`,
`includeKeys:["learning_plan"]`, `auto:false`. The run selected the real Oates
record (`cmu1l8hb902zuf18kkqey5d7g`) as a priority book so a citation path
existed, but kept `exclusiveBooks:false`.

Job: `6c076b55ef2a22e39084e173`
Proposal: `prop_29dedd7adaf69c58850d4093` (`fresh-result.json`).

Week 1 produced:

- Course Orientation
- Institutional vision, mission, goals and objectives (VMG/VMGO)
- Course overview, requirements, grading system and classroom policies
- Gender and Development (GAD) policy and gender-responsive, inclusive research
  practices
- Responsible Use of AI in research and academic integrity

All four DLOs use measurable openers, including GAD and responsible AI outcomes.
There is no `week1_repaired` event.

Week 1's `references` cell is **empty** in this run, and there is no Week 1
`referenceMapping`/`referenceReview`. The planner cited weeks 2–9 only; the
selected Oates record is used later. Therefore this live run makes **no Week 1
citation-coverage claim at all** — it cannot be a false `complete`. That is the
honest empty-citation outcome, not a demonstration of the new gap path.

The later citations use the public OPAC URL, e.g.:

`Oates, Briony J. 2022. Researching information systems and computing. SAGE.
https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29748.`

No localhost URL appears.

## 3. B-shaped contract test (the false-complete case)

The exact B shape — a compound Week 1 with GAD and Responsible Use of AI, plus
generic research-methods evidence — is covered by
`backend/tests/ai-citation-required-units.test.js`, run with the real planner,
assessment run, evaluator, and shared schema:

- `mapping.topics[0].requiredUnits` = the GAD and AI authored units.
- Both units are re-judged under component scope.
- `status: "partial"`, not `complete`.
- Two named gaps:
  `{ unitId: "u1", phrase: "Gender and Development (GAD) policy ...",
  reason: "requested_topic_uncited" }` and the AI unit equivalent.
- The assignment set, sources, evidence, rendered citations and citation-cell
  hash are byte-identical to the no-requested-concept run.
- `reviewFromMapping` returns `advisoryVerdict: "partial"`, `rowStatus:
  "partial"`, and both unit phrases in `uncoveredSubtopics`.
- `validateRowMapping` accepts the mapping; `complete` with a unit gap is
  rejected.

A D-shaped test gives the GAD book full component-scope coverage, clears that
unit's gap, and leaves only the AI gap. No requested concepts keeps the old
`complete`/no-`requiredUnits` shape and adds zero judge calls.

## 4. Verification

- New contract file alone: **10/10 pass**.
- Focused contract + Week 1 + stale-binding + scope + catalog suites:
  **60/60 pass**.
- Citation integration batch (8 files): **204/204 pass** with
  `EVIDENCE_ORACLE_ENABLED=false`; the repository `.env` enables the oracle, so
  the byte-identical legacy fixture must be run with that flag off. The same
  test passes on base `9f4ae060` with the flag off.
- Frontend section-choice + coordination: **38/38 pass**; `pnpm type-check`
  clean.
- ESLint on all changed JS/test files: clean.

The three failures in the broader catalog-assisted batch
(`ai-catalog-assisted-generation.test.js` test 31,
`ai-catalog-assisted-integration-replay.test.js` tests 38 and 44) reproduce at
base `9f4ae060`; they are unrelated to this contract.

## 5. Cleanup

`cleanup.json` records:

- Both `qa-v6-*` clones deleted with their proposals.
- Residual `qa-v6-*` clones: **0**.
- Source ITA 315 hash `5abb96e8…`, `updatedAt`
  `2026-11-24T22:18:31.083Z`, 13 LP / 13 outline rows, proposal count 1 —
  unchanged.

No user draft, source proposal, or accepted plan was modified.
