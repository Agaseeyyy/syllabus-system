# Named-section Auto binding + Week 1 citation live check

Repo: `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`
Deployed HEAD for this receipt: `7b2f0a18`
Backend: `http://127.0.0.1:5000` (parent `node --watch` process)
Date: 2026-11-29 (Asia/Manila)

Source: `dae_p2_e2` (ITA 315). All runs used disposable `qa-v6-*` DRAFT
clones; no proposal was applied. Source hash, `updatedAt`, row counts, and
proposal count are unchanged; `cleanup.json` is the receipt.

---

## 1. Before the fix

Live job `e6920a51e9ac626154915544` used the exact prompt:

> Create the learning plan for this course. For Week 1, explicitly include GAD
> policy (Gender and Development) and Responsible Use of AI as topics. Add
> measurable outcomes for gender-responsive and inclusive research practices and
> for responsible AI use. Use a formal academic tone and concise topic phrasing.

The classifier routed `learning_plan`, `course_outline`, `course_outcomes`, and
the service returned:

> This request reads as a change to learning_plan, course_outline, course_outcomes. Which section should SAM update?

even though the instruction explicitly named the Learning Plan.

`afd916c5` adds `narrowAutoRouteToNamedBinding`: when `effectiveBinding` is
`named_section` with exactly one key, the instruction names exactly that one
section, and the classifier routed that key among several, the strategy's
`sectionKeys`/`scopeKeys` route is narrowed to the named key before the
multi-key ask. Two named sections, no named section, and a named key the
classifier did not route still ask.

## 2. After the fix — exact same prompt

Job: `21cf9ea4ee62b4d773c8bc8d`
Proposal: `prop_cdc09f760b1406a02b61a6cb`
Terminal: `done`
No `SECTION_CHOICE` event; no clarification.

Week 1 content:

- Course Orientation and Foundations of Research in Computing
- Course orientation: VMG, grading system, policies, requirements, and
  consultation schedule
- Purpose and products of research in computing
- Overview of the research process and its phases
- Researcher responsibilities, ethics, and inclusive research practice
- GAD policy: gender-responsive and inclusive research practice
- Responsible use of AI in research conduct and documentation

Week 1 outcomes include measurable GAD and responsible-AI outcomes.

### Citation contract on the same run

`requiredUnits` now contains both requested authored units:

1. `GAD policy: gender-responsive and inclusive research practice`
2. `Responsible use of AI in research conduct and documentation`

The Week 1 mapping is `partial`, not `complete`, with two named gaps:

```json
[
  { "unitId": "u1", "phrase": "GAD policy: gender-responsive and inclusive research practice",
    "status": "unsupported", "reason": "requested_topic_uncited" },
  { "unitId": "u2", "phrase": "Responsible use of AI in research conduct and documentation",
    "status": "unsupported", "reason": "requested_topic_uncited" }
]
```

`reviewFromMapping` returns `advisoryVerdict: "partial"`, `rowStatus: "partial"`,
and both phrases in `uncoveredSubtopics`. The row keeps its three real catalog
citations (Oates, Newhart, Tang) unchanged; no citation was fabricated:

- `Oates, Briony J. 2022. Researching information systems and computing. SAGE.
  https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29748.`
- `Newhart, Michelle. 2023. Understanding research methods. Routledge.
  https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29253.`
- `Tang, Herman. 2021. Engineering research. John Wiley & Sons, Inc.
  https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=33169.`

This is the live proof of both fixes: the named Learning Plan was not turned
into a section-choice question, and the explicitly requested GAD/RAI topics
could no longer be reported as fully supported by generic research-methods
books. `extractRequestedConcepts` now strips the literal trailing `as topics`
from a requested theme, so the RAI unit is recognized (the first post-fix run
before `7b2f0a18` recognized GAD only and was still `partial`).

### Section choice remains correct for a real ambiguity

The add request on an existing plan:

> Add GAD policy and Responsible Use of AI to Week 1 only. Do not change any other week.

Job `593c27a1f9ab9a53a088f909` still returns the intended neutral card:

> Week 1 appears in the Learning Plan and the Course Outline. Which should I update?

Options:

- `Learning Plan only (outline can sync)` — Recommended
- `Course Outline only`

This is the good ambiguity, not the fixed misroute.

## 3. What this run does not prove

- The repaired-row path: this full/Auto run had Week 1 content at citation
  planning, so Week 1 got a mapping. Rows 1/10/11 were repaired after planning
  and still lack mappings; the repaired-topic re-plan fix is tracked separately.
- Topic confinement in later weeks: this run's Week 1 held; later-week
  repetition remains prompt-level model variance.
- A non-empty Week 1 citation set for GAD/RAI: the generic books do not support
  those units, so the honest result is `partial` with two gaps. The catalog has
  no Omorog/PCW/CHED policy records.

## 4. Verification

- `backend/tests/scope-week-binding.test.js`: **16/16**
- `backend/tests/ai-week1-orientation-prompt.test.js`: **8/8**
- `backend/tests/ai-route-retry-fix.test.js`: **12/12**
- `frontend/test/section-choice-clarification.test.tsx`: **9/9**
- `backend/tests/ai-crosscutting-fixes.test.js`: **14/14** (including the
  trailing-`as topics` extraction case)
- `backend/tests/ai-update-generation-pipeline.test.js`: **46 passed, 2
  pre-existing failures** (the same schema-drift tests fail at base `98b73043`
  with these changes stashed)
- ESLint on changed files: clean.

## 5. Cleanup

`cleanup.json` records both clones deleted with their proposals, residual
`qa-v6-*` clones **0**, and source ITA 315 unchanged:

- hash `5abb96e8e453a8b69e4dc000e2b77d2e4a1f0f8430ee904511c94a8e30357944`
- `updatedAt` `2026-11-24T22:18:31.083Z`
- 13 LP rows / 13 outline rows
- proposal count 1
