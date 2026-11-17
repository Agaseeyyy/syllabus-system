# 26 · FIL-BLIS (rerun) — FILIPINO PARSING WATCH

**Verdict: FAIL (hard citation-evidence gate) — but Filipino instruction parsing PASSED.**

- Mode: `segment` · includeKeys `[learning_plan]` · instruction verbatim (Tagalog): "Idagdag ang napiling aklat sa Weeks 2-4 ng Learning Plan."
- Selected book: `cmu1j2fkf01a99g8k4gsolfsg` (Introduction to library cataloging, 2024) · exclusive: false
- Submit `202` → `failed`, `GENERATION_FAILED` in 14.352s · 9 events · proposal: none
- M2 model event: "Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)"

## FILIPINO PARSING EVIDENCE (verbatim)

The Tagalog instruction with embedded English week labels was understood: `authorized` event — "Authorized target fixed before generation: Resolve the requested changes within learning_plan; preserve unrelated content and managed values."; `operation_ready` — "2 operation(s) validated in Learning Plan."; `failed` event localizes to "Week 2 (5 Contact Hrs. : 2 Lec , 3 Lab) (row 2)". So `Idagdag… Weeks 2-4 … Learning Plan` resolved to the learning_plan section and the requested week range; no language confusion, no wrong-section write.

## Failure evidence (verbatim)

`terminal.json.error`:
> "Week 2 (5 Contact Hrs.: 2 Lec , 3 Lab) (row 2): 1 citation was requested but only 0 could be matched to supported catalog or verified non-book evidence or an explicitly designated course-suitable general reading. No requested citation could be matched to supported evidence. The evidence review recorded: no supported evidence. Regenerate the citation edit or update the bibliography together. Your saved content has not changed."

`grounding_gap` event: "Bibliography constraints need review: campus_minimum_unmet_or_unresolved. No unrelated sources were added to fill a quota."

`citation_plan` event: "Component-level citation planning: 0 complete, 0 partial, 1 without support, 1 uncovered component(s). Searches: 0 campus, 0 backup; 0 evidence pair(s). Assessment calls: 0/32; elapsed 0s/240s."

The selected book has 4 chunks and an embedding in the catalog. Fail-closed; no draft change, no proposal.

## Rubric

| Criterion | Result |
|---|---|
| Filipino instruction parsing | PASS — section + week range resolved correctly (verbatim above) |
| Subject-appropriateness | n/a (no LP produced) |
| LP row completeness | n/a (0 rows) |
| Formatting | n/a |
| M2 model event | present |
| Clarification card on partial | not fired (hard refusal) |
| Refusal message clean (D2/D3) | PASS — 0 HTML tags / 0 entities |
| No 500s | PASS |
| Exclusive: zero unselected cited | n/a |

## Artifacts

`payload.json` · `submit.json` · `terminal.json` · `events.json` (FULL, 9) · `proposal.json` (`_none`) · `timings.json` · `transport.json` · `quality.json`
