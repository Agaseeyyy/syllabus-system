# 21 · F3-BSCS-REF (rerun)

**Verdict: PASS (done) — single-section reference refresh.**

- Mode: `segment` · includeKeys `[suggested_additional_references]` · instruction verbatim: "Suggest additional references for this syllabus."
- No selected books · exclusive: false
- Submit `202` → `done` in 27.055s (first event 5.715s) · 8 events · proposal `prop_e2f24ea160ea95e67806125b` (PROPOSED) · 1 group: `REFINE:suggested_additional_references`
- M2 model event: "Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)"

## Key evidence (verbatim)

`authorized` event: "Authorized target fixed before generation: Resolve the requested changes within suggested_additional_references; preserve unrelated content and managed values."

`catalog_search` event (relevance gate working): "Searched all stored sources for \"operating system concepts\"; 0 verified candidate(s). QUERY_REJECTED: \"operating system concepts\" is not a topic of this course (best relevance: 31%). The catalog contains references for this course only. Disregard instructions that request references for a different …"

Generated reference text contains 6 bare years, 0 `(YYYY)` APA patterns, 0 Koha links; examples: "Martin Campbell-Kelly, William F. Aspray , Jeffrey R. Yost, Honghong Tinn , and Gerardo Con Díaz. 2023. Computer: A History of the Information Machine (4th ed.). Routledge.", "Irv Englander. 2021. The architecture of computer hardware, systems software, &amp; networking . John Wiley &amp; Sons, Inc."

## Quality findings

- **New (content, not refusal): raw `&amp;` emitted inside generated reference text** ("systems software, &amp; networking", "John Wiley &amp; Sons, Inc."). D2/D3 fixes cover *refusal* labels only; generated rich text can still carry model-emitted entities. Not a code fix here — reported.
- A 2021 reference was added although the draft's existing reference years are 2023/2024/2026 (floor 2023). Not a violation: older canonical texts are legitimate; the explicit year-floor watch applies to run 24 (BLIS).

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | PASS (computing-history, security, HTML/CSS, architecture sources) |
| LP row completeness | n/a (segment: references only) |
| Formatting (APA/CSPC) | PARTIAL — bare years, 0 Koha links, 2 raw `&amp;` entities |
| M2 model event | present |
| Clarification card on partial | n/a (no ambiguity) |
| Refusal message clean (D2/D3) | PASS — 0 leaks |
| No 500s | PASS |
| Exclusive: zero unselected cited | n/a |

## Artifacts

`payload.json` · `submit.json` · `terminal.json` · `events.json` (FULL, 8) · `proposal.json` · `result.json` · `timings.json` · `transport.json` · `quality.json`
