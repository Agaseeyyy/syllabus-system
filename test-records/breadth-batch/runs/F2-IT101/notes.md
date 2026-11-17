# F2-IT101

**Verdict:** PASS (with finding)

- Mode: `full`
- Instruction: "Use the selected books as the primary sources for the learning plan."
- Selected books: 3 · exclusive: false · revision: false
- Status: `done` · clarification: false
- Timings: first event 2.445s · terminal 70.111s · events 14
- M2 model event: Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)
- Proposal: `prop_a61e312008edcd62e6352ebf` (PROPOSED) · groups: REGENERATE:suggested_additional_references(1206), REGENERATE:course_assessment_measures(10004), REGENERATE:continuous_quality_improvement_measures(1310), REGENERATE:course_outcomes(2921), REGENERATE:course_outline(4155), REGENERATE:alignment_assessment_tasks(4066), REGENERATE:learning_plan(21355), REGENERATE:course_requirements(1354), REGENERATE:grading_system(647)
- LP rows: 13 · fill: {"content_area":"13/13","desired_learning_outcomes":"13/13","teaching_learning_activities":"13/13","assessment_tasks":"13/13","references":"7/13","resources_materials":"13/13","time_frame":"13/13"}
- LP refs: 13 (Koha links 13, literal "N/A" 0)

## Findings

- Full mode with 3 intro-computing books selected. 13 LP rows, 9 sections regenerated.
- FINDING: none of the 3 selected books ('Introduction to computing' cmu1j2t6d, 'Introduction to computer theory' cmu1kbthf, 'Introduction to computing systems' cmtsgcryz) appear in the LP references.
- Event evidence: `citation_selection` → '3 instructor-selected catalog book(s) will be prioritized'; then 'Instructor-selected books were prioritized: **0 supported candidate(s), 27 candidate(s) considered**'.
- Fail-closed evidence check rejected all 3 selected books; pipeline substituted other computing books. Selection is a priority hint, not a guarantee.

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | see findings |
| LP row completeness | 7/13 refs; others see fill map |
| Formatting (APA/CSPC) | 13/13 with Koha links |
| M2 model event | present |
| Clarification on partial | not fired |
| Specific refusal message | n/a |
| No 500s | yes |
| Exclusive: zero unselected cited | n/a |

## Artifacts

`events.json` · `payload.json` · `proposal.json` · `quality.json` · `result.json` · `terminal.json` · `timings.json`
