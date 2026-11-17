# F4-IT101-MULTI

**Verdict:** PASS (with finding)

- Mode: `segment` · includeKeys: `["learning_plan","course_outcomes","alignment_assessment_tasks"]`
- Instruction: "Generate the Learning Plan, Course Outcomes, and Alignment of Assessment Tasks."
- Selected books: 0 · exclusive: false · revision: false
- Status: `done` · clarification: false
- Timings: first event 2.337s · terminal 46.723s · events 5
- M2 model event: Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)
- Proposal: `prop_11e19cd2c8d2bf5728c81693` (PROPOSED) · groups: REGENERATE:course_outcomes(2769), REGENERATE:alignment_assessment_tasks(3919), REGENERATE:learning_plan(16657)
- LP rows: 14 · fill: {"content_area":"12/14","desired_learning_outcomes":"12/14","teaching_learning_activities":"14/14","assessment_tasks":"14/14","references":"11/14","resources_materials":"14/14","time_frame":"14/14"}
- LP refs: 11 (Koha links 9, literal "N/A" 2)

## Findings

- Segment [learning_plan, course_outcomes, alignment_assessment_tasks]. 46.7s, 5 events, 3 groups — all three requested sections, nothing extra.
- 14 LP rows; references 11/14; 2 "N/A" placeholder refs again.
- Multi-section scoping correct.

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | see findings |
| LP row completeness | 11/14 refs; others see fill map |
| Formatting (APA/CSPC) | 9/11 with Koha links |
| M2 model event | present |
| Clarification on partial | not fired |
| Specific refusal message | n/a |
| No 500s | yes |
| Exclusive: zero unselected cited | n/a |

## Artifacts

`events.json` · `payload.json` · `proposal.json` · `quality.json` · `result.json` · `terminal.json` · `timings.json`
