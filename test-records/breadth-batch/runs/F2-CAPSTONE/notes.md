# F2-CAPSTONE

**Verdict:** FAIL (scope defect)

- Mode: `full`
- Instruction: "Build the capstone syllabus around the selected capstone and research guides."
- Selected books: 3 · exclusive: false · revision: false
- Status: `done` · clarification: false
- Timings: first event 2.392s · terminal 19.381s · events 3
- M2 model event: Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)
- Proposal: `prop_32a191c4fcc1e8d838f72b8e` (PROPOSED) · groups: REGENERATE:suggested_additional_references(1608)

## Findings

- Payload mode=full with 3 capstone books. Result: ONLY suggested_additional_references (1608 chars, 1 group) in 19.4s.
- Same defect class as F2-RESEARCH: full mode silently narrowed to references-only by instruction classification ('Build the capstone syllabus around the selected capstone and research guides').
- No clarification card.

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | n/a (no LP generated) |
| LP row completeness | n/a |
| Formatting (APA/CSPC) | n/a |
| M2 model event | present |
| Clarification on partial | not fired |
| Specific refusal message | n/a |
| No 500s | yes |
| Exclusive: zero unselected cited | n/a |

## Artifacts

`events.json` · `payload.json` · `proposal.json` · `quality.json` · `result.json` · `terminal.json` · `timings.json`
