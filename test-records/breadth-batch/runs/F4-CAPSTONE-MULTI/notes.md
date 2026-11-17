# F4-CAPSTONE-MULTI

**Verdict:** PASS (with finding)

- Mode: `segment` · includeKeys: `["course_outcomes","learning_plan"]`
- Instruction: "Generate Course Outcomes and the Learning Plan for the capstone course."
- Selected books: 0 · exclusive: false · revision: false
- Status: `done` · clarification: false
- Timings: first event 3.129s · terminal 36.931s · events 6
- M2 model event: Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)
- Proposal: `prop_4db0e8fb6a44a4c93a2581ea` (PROPOSED) · groups: REGENERATE:course_outcomes(3907), REGENERATE:learning_plan(13072)
- LP rows: 10 · fill: {"content_area":"10/10","desired_learning_outcomes":"10/10","teaching_learning_activities":"10/10","assessment_tasks":"10/10","references":"8/10","resources_materials":"10/10","time_frame":"10/10"}
- LP refs: 8 (Koha links 6, literal "N/A" 2)

## Findings

- Segment [course_outcomes, learning_plan]. 36.9s, 6 events, 2 groups — correct scope.
- 10 LP rows; references 8/10; 2 "N/A" placeholders.

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | see findings |
| LP row completeness | 8/10 refs; others see fill map |
| Formatting (APA/CSPC) | 6/8 with Koha links |
| M2 model event | present |
| Clarification on partial | not fired |
| Specific refusal message | n/a |
| No 500s | yes |
| Exclusive: zero unselected cited | n/a |

## Artifacts

`events.json` · `payload.json` · `proposal.json` · `quality.json` · `result.json` · `terminal.json` · `timings.json`

## Retry note

First submit `890dc2f0c749322ac4d187f1` expired auth during poll (exit 4) and was retried as
`7006e67bed32f73d568d6ade`. The first job completed server-side anyway and persisted an orphan
proposal `prop_27f07ff66bc4ea3ea7fae5e6` (PROPOSED, 13:24:19). Observation: an aborted client poll
does not cancel the server-side job, so a retry can create a duplicate proposal. This accounts for
the +14 PROPOSED delta against 13 recorded proposals.
