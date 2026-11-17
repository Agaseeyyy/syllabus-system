# F3-IT101-LP

**Verdict:** PASS (with finding)

- Mode: `segment` · includeKeys: `["learning_plan"]`
- Instruction: "Generate the Learning Plan only."
- Selected books: 0 · exclusive: false · revision: false
- Status: `done` · clarification: false
- Timings: first event 2.44s · terminal 34s · events 5
- M2 model event: Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)
- Proposal: `prop_fe69420fd4c3546c735baaa4` (PROPOSED) · groups: REGENERATE:learning_plan(18999)
- LP rows: 13 · fill: {"content_area":"12/13","desired_learning_outcomes":"12/13","teaching_learning_activities":"13/13","assessment_tasks":"13/13","references":"12/13","resources_materials":"13/13","time_frame":"13/13"}
- LP refs: 12 (Koha links 10, literal "N/A" 2)

## Findings

- Segment [learning_plan] only. 34.0s, 5 events, 1 proposal group. Correct scope — only learning_plan changed.
- 13 LP rows; content/outcomes/activities/assessment/resources/time_frame 12-13/13; references 12/13.
- FINDING: 2 reference values are the literal string "N/A" (placeholder leakage into submitted cells).
- Week 1 references cell is empty.

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | see findings |
| LP row completeness | 12/13 refs; others see fill map |
| Formatting (APA/CSPC) | 10/12 with Koha links |
| M2 model event | present |
| Clarification on partial | not fired |
| Specific refusal message | n/a |
| No 500s | yes |
| Exclusive: zero unselected cited | n/a |

## Artifacts

`events.json` · `payload.json` · `proposal.json` · `quality.json` · `result.json` · `terminal.json` · `timings.json`
