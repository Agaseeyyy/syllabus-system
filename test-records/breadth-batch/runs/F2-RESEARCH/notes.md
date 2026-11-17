# F2-RESEARCH

**Verdict:** FAIL (scope defect)

- Mode: `full`
- Instruction: "Use the selected research methods books as core readings."
- Selected books: 2 · exclusive: false · revision: false
- Status: `done` · clarification: false
- Timings: first event 2.539s · terminal 13.543s · events 4
- M2 model event: Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)
- Proposal: `prop_df42848b6f568f12ea0615c2` (PROPOSED) · groups: REFINE:suggested_additional_references(597)

## Findings

- Payload mode=full with 2 research books. Result: ONLY suggested_additional_references regenerated (597 chars, REFINE) in 13.5s.
- Event: 'Authorized target fixed before generation: Resolve the requested changes within suggested_additional_references'.
- DEFECT: full mode + instruction 'Use the selected research methods books as core readings' was silently narrowed to a references-only REFINE by the request-strategy classifier. No clarification card. mode=full is not authoritative when an instruction is present.
- Same syllabus, no books (F1-RESEARCH) produced 9 sections — so this is instruction-driven, not fixture-driven.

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
