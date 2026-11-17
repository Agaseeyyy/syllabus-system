# F2-BSCS

**Verdict:** BLOCKED (fixture)

- Mode: `segment` · includeKeys: `["learning_plan"]`
- Instruction: "Use the selected books as core readings in the learning plan."
- Selected books: 2 · exclusive: false · revision: false
- Status: `submit` · clarification: ?
- Body (verbatim): {"success":false,"message":"The program chair must configure this program's PO/PI catalog. The program chair must configure the program signatory. Select at least one program outcome."}

## Findings

- Submit HTTP 400: "The program chair must configure this program's PO/PI catalog. The program chair must configure the program signatory. Select at least one program outcome."
- Root cause: imported BSCS syllabus has selectedProgramOutcomes=[] (verified via SELECT). Backend creationContext requires ≥1 PO.
- First attempt 401'd at draft-read; retry after cookie refresh hit the 400. Not a pipeline defect — fixture gap.

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | n/a (no LP generated) |
| LP row completeness | n/a |
| Formatting (APA/CSPC) | n/a |
| M2 model event | MISSING |
| Clarification on partial | not fired |
| Specific refusal message | n/a |
| No 500s | n/a |
| Exclusive: zero unselected cited | n/a |

## Artifacts

`payload.json` · `quality.json` · `terminal.json`
