# 22 · F2-BLIS (rerun)

**Verdict: FAIL — hard citation-evidence gate (not a 400).**

- Mode: `segment` · includeKeys `[learning_plan]` · instruction verbatim: "Use the selected books in the learning plan."
- Selected books: `cmu1j2fkf01a99g8k4gsolfsg` (Introduction to library cataloging, 2024), `cmu1llml203q2f18kxhrjpkce` (Learn library cataloguing, 2022) · exclusive: false
- Submit `202` → `failed`, `GENERATION_FAILED` in 23.643s · 8 events · proposal: none
- M2 model event: "Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)"

## Key evidence (verbatim)

`terminal.json.error`:
> "Week 2 (5 Contact Hrs.: 2 Lec , 3 Lab) (row 2): 2 citations were requested but only 0 could be matched to supported catalog or verified non-book evidence or an explicitly designated course-suitable general reading. No requested citation could be matched to supported evidence. The evidence review recorded: no supported evidence. Regenerate the citation edit or update the bibliography together. Your saved content has not changed."

`repair` event: "Repairing values for the same authorized operations: Reference additions must preserve verified catalog titles, years and bibliographic facts. Citation formatting and author initials may change; do not invent publication details. Replace these unverified entries using only the supplied verifiedCitat…"

`citation_plan` event: "Component-level citation planning: 0 complete, 0 partial, 1 without support, 1 uncovered component(s). Searches: 0 campus, 0 backup; 2 evidence pair(s). Assessment calls: 2/32; elapsed 2s/240s."

Both selected books exist in the catalog with 4 chunks each and embeddings. Fail-closed; no draft change, no proposal.

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | n/a (no LP produced) |
| LP row completeness | n/a (0 rows) |
| Formatting | n/a |
| M2 model event | present |
| Clarification card on partial | not fired (hard refusal) |
| Refusal message clean (D2/D3) | PASS — 0 HTML tags / 0 entities |
| No 500s | PASS |
| Exclusive: zero unselected cited | n/a |

## Artifacts

`payload.json` · `submit.json` · `terminal.json` · `events.json` (FULL, 8) · `proposal.json` (`_none`) · `timings.json` · `transport.json` · `quality.json`
