# F3-NETWORKING-TAG

**Verdict:** FAIL (duplicate, correct)

- Mode: `segment` · includeKeys: `["learning_plan"]`
- Instruction: "Idagdag ang mga napiling libro sa Weeks 5-6 ng Learning Plan."
- Selected books: 1 · exclusive: false · revision: false
- Status: `failed` · reasonCode: `CONSTRAINT_VIOLATION` · clarification: true
- Error (verbatim): "The selected book (Jena, S. R. 2023, Cisco Packet Tracer Implementation: Building and Configuring Networks) is already present in the Weeks 5-6 References cell, so no duplicate citation will be added; the existing entry is preserved as-is."
- Timings: first event 3.889s · terminal 10.016s · events 3
- M2 model event: Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)

## Findings

- Filipino: 'Idagdag ang mga napiling libro sa Weeks 5-6 ng Learning Plan.' Segment [learning_plan], 1 packet-tracer book. 10.0s, CONSTRAINT_VIOLATION, requiresClarification=TRUE.
- Filipino parsed correctly: scope=learning_plan, weeks 5-6, single selected book.
- Verbatim: 'The selected book (Jena, S. R. 2023, Cisco Packet Tracer Implementation...) is already present in the Weeks 5-6 References cell, so no duplicate citation will be added; the existing entry is preserved as-is.'
- Duplicate guard works. FINDING: status=failed for a no-op-correct case; should arguably be a no_changes success.

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | n/a (no LP generated) |
| LP row completeness | n/a |
| Formatting (APA/CSPC) | n/a |
| M2 model event | present |
| Clarification on partial | fired |
| Specific refusal message | yes (quoted above) |
| No 500s | yes |
| Exclusive: zero unselected cited | n/a |

## Artifacts

`events.json` · `payload.json` · `proposal.json` · `quality.json` · `terminal.json` · `timings.json`
