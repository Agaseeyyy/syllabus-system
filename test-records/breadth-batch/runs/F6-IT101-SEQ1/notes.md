# F6-IT101-SEQ1

**Verdict:** PASS

- Mode: `segment` · includeKeys: `["learning_plan"]`
- Instruction: "Generate the Learning Plan first with detailed weekly topics and outcomes."
- Selected books: 0 · exclusive: false · revision: false
- Status: `done` · clarification: false
- Timings: first event 2.362s · terminal 41.89s · events 6
- M2 model event: Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)
- Proposal: `prop_fe90e909101b5f4312d60aaa` (PROPOSED) · groups: REGENERATE:learning_plan(21179)
- LP rows: 14 · fill: {"content_area":"13/14","desired_learning_outcomes":"14/14","teaching_learning_activities":"14/14","assessment_tasks":"14/14","references":"12/14","resources_materials":"14/14","time_frame":"14/14"}
- LP refs: 12 (Koha links 10, literal "N/A" 2)

## Findings

- Sequential step 1: segment [learning_plan]. 41.9s, 6 events, 1 group.
- 14 LP rows with detailed weekly topics; references 12/14; 2 "N/A" placeholders.

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | see findings |
| LP row completeness | 12/14 refs; others see fill map |
| Formatting (APA/CSPC) | 10/12 with Koha links |
| M2 model event | present |
| Clarification on partial | not fired |
| Specific refusal message | n/a |
| No 500s | yes |
| Exclusive: zero unselected cited | n/a |

## Artifacts

`events.json` · `payload.json` · `proposal.json` · `quality.json` · `result.json` · `terminal.json` · `timings.json`
