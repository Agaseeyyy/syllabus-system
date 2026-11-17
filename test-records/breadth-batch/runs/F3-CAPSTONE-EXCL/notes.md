# F3-CAPSTONE-EXCL

**Verdict:** FAIL (exclusive boundary)

- Mode: `segment` · includeKeys: `["learning_plan"]`
- Instruction: "Add the selected books to Week 3 of the Learning Plan."
- Selected books: 5 · exclusive: true · revision: false
- Status: `failed` · reasonCode: `INVALID_GENERATION` · clarification: false
- Error (verbatim): "The authorized edits could not be validated. No content changed. Reference additions must preserve verified catalog titles, years and bibliographic facts. Citation formatting and author initials may change; do not invent publication details. Replace these unverified entries using only the supplied verifiedCitations, omitting unsupported editions and coauthors: Challiz D. Omorog. 2020.Thesis & Capstone Project Guidebook For the Computing Programs.\nACM Citation Style and Reference Formats. 2019. Retrieved from https://www.acm.org/publications/authors/reference-formatting\nErich C. Fein, John Gilmour, Tanya Machin, and Liam Hendry. 2021. Statistics for Research Students. University of Southern Queensland\nJohn W. Creswell and Vicki L. Plano Clark.2018. Designing and Conducting Mixed Methods Research (Third Edition). SAGE Publications Inc."
- Timings: first event 2.885s · terminal 27.379s · events 4
- M2 model event: Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)

## Findings

- Boundary: segment [learning_plan], exclusiveBooks=true, 5 capstone books. Failed in 27.4s, INVALID_GENERATION.
- Repair pass could not resolve 4 unverified citations (Omorog 2020; ACM 2019; Fein et al. 2021; Creswell & Plano Clark 2018) — none had catalog links.
- Exclusive mode DID hold: no unselected catalog book was cited. But the run hard-fails with no proposal and requiresClarification=false.
- DEFECT: reference-validation failure in exclusive mode yields a bare failed job rather than an actionable clarification.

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
| Exclusive: zero unselected cited | see findings |

## Artifacts

`events.json` · `payload.json` · `proposal.json` · `quality.json` · `terminal.json` · `timings.json`
