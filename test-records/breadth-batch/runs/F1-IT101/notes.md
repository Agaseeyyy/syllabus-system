# F1-IT101

**Verdict:** PASS

- Mode: `full`
- Instruction: "Generate a complete introduction to computing syllabus with a 15-week learning plan and APA references."
- Selected books: 0 · exclusive: false · revision: false
- Status: `done` · clarification: false
- Timings: first event 2.437s · terminal 74.736s · events 12
- M2 model event: Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)
- Proposal: `prop_fe598df0b386631b5b1ec3d6` (PROPOSED) · groups: REGENERATE:suggested_additional_references(2033), REGENERATE:course_assessment_measures(6746), REGENERATE:continuous_quality_improvement_measures(1121), REGENERATE:course_outcomes(2947), REGENERATE:course_outline(3997), REGENERATE:alignment_assessment_tasks(3575), REGENERATE:learning_plan(23295), REGENERATE:course_requirements(1304), REGENERATE:grading_system(754)
- LP rows: 13 · fill: {"content_area":"13/13","desired_learning_outcomes":"13/13","teaching_learning_activities":"13/13","assessment_tasks":"13/13","references":"9/13","resources_materials":"13/13","time_frame":"13/13"}
- LP refs: 19 (Koha links 19, literal "N/A" 0)

## Findings

- Full mode, no books, near-empty S1. Regenerated 9 sections; 13 LP rows.
- Subject-appropriate: computer architecture (Englander), OS (Holmes), DB (Gillenson), computer organization (Keshari) — all fit Intro to Computing.
- References 9/13 rows filled; 19 catalog citations, all with Koha links. No invented sections.
- M2 model event present. No clarification needed. No 500s.

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | see findings |
| LP row completeness | 9/13 refs; others see fill map |
| Formatting (APA/CSPC) | 19/19 with Koha links |
| M2 model event | present |
| Clarification on partial | not fired |
| Specific refusal message | n/a |
| No 500s | yes |
| Exclusive: zero unselected cited | n/a |

## Artifacts

`events.json` · `payload.json` · `proposal.json` · `quality.json` · `result.json` · `terminal.json` · `timings.json`
