# F2-BLIS

**Verdict:** BLOCKED (fixture)

- Mode: `segment` · includeKeys: `["learning_plan"]`
- Instruction: "Use the selected books in the learning plan."
- Selected books: 2 · exclusive: false · revision: false
- Status: `submit` · clarification: ?
- Body (verbatim): {"success":false,"message":"The program chair must configure this program's PO/PI catalog. Select at least one program outcome."}

## Findings

- Submit HTTP 400: "The program chair must configure this program's PO/PI catalog. Select at least one program outcome." (no signatory clause).
- Root cause: imported BLIS syllabus has selectedProgramOutcomes=[] (verified via SELECT).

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
