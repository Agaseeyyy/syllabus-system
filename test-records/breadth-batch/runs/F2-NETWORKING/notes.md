# F2-NETWORKING

**Verdict:** FAIL (citation shortfall)

- Mode: `full`
- Instruction: "Use the selected networking books in the learning plan."
- Selected books: 2 · exclusive: false · revision: false
- Status: `failed` · reasonCode: `GENERATION_FAILED` · clarification: false
- Error (verbatim): "Week 1 (5 hrs: 2 Lec, 3 Lab) (row 1): 2 citations were requested but only 0 could be matched to supported catalog or verified non-book evidence or an explicitly designated course-suitable general reading. No requested citation could be matched to supported evidence. The evidence review recorded: no supported evidence. Regenerate the citation edit or update the bibliography together. Your saved content has not changed."
- Timings: first event 3.498s · terminal 22.374s · events 8
- M2 model event: Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)

## Findings

- Full mode, 2 networking books (packet-tracer + networking fundamentals). Failed in 22.4s, GENERATION_FAILED.
- Verbatim: 'Week 1 (5 hrs: 2 Lec, 3 Lab) (row 1): 2 citations were requested but only 0 could be matched to supported catalog or verified non-book evidence... The evidence review recorded: no supported evidence.'
- Message specific (week/row/reason) — rubric pass on specificity. requiresClarification=false.

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | n/a (no LP generated) |
| LP row completeness | n/a |
| Formatting (APA/CSPC) | n/a |
| M2 model event | present |
| Clarification on partial | not fired |
| Specific refusal message | yes (quoted above) |
| No 500s | yes |
| Exclusive: zero unselected cited | n/a |

## Artifacts

`events.json` · `payload.json` · `proposal.json` · `quality.json` · `terminal.json` · `timings.json`
