# 20 · F2-BSCS (rerun)

**Verdict: FAIL — hard citation-identity gate (not a 400; the original PO/PI 400 is CLEARED).**

- Mode: `segment` · includeKeys `[learning_plan]` · instruction verbatim: "Use the selected books as core readings in the learning plan."
- Selected books: `cmtsgcryz0062cz8ky1ao6x74` (Introduction to computing systems, 2020), `cmu1j2t6d01al9g8kdbhbzzku` (Introduction to computing, 2023) · exclusive: false
- Submit `202` → terminal status `failed`, reasonCode `GENERATION_FAILED`, 24.374s terminal · 4 events · proposal: none
- M2 model event: "Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)"

## Key evidence (verbatim)

`terminal.json.error`:
> "Weeks 1-2 (10 hrs : 4 Lec , 6 Lab) (row 1): the citation \"Martin Campbell Kelly, William F. Aspray, Jeffrey R. Yost, Honghong Tinn, and Gerardo Con Díaz. 2023. Computer: A History of the Information Machine (4th ed.).…\" was refused because its identity could not be resolved to a catalog record. Select distinct, exactly identified catalog or verified non-book sources. Complete bibliographies must also contain each weekly source."

The cited item is a pre-existing bibliography entry in this draft whose catalog spelling is `Martin Campbell-Kelly` (hyphenated); the model emitted `Martin Campbell Kelly`, breaking identity resolution. Both selected books exist in the catalog with chunks (1 / 5) and embeddings. Fail-closed; no draft change, no proposal.

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | n/a (no LP produced) |
| LP row completeness | n/a (0 rows) |
| Formatting (APA/CSPC) | n/a |
| M2 model event | present |
| Clarification card on partial | not fired (hard refusal, not a partial) |
| Refusal message clean (D2/D3) | PASS — 0 HTML tags / 0 entities in error + all event messages |
| No 500s | PASS (submit 202; terminal 200; backend log 0×500) |
| Exclusive: zero unselected cited | n/a (exclusiveBooks:false) |

## Artifacts

`payload.json` · `submit.json` · `terminal.json` · `events.json` (FULL, 4) · `proposal.json` (`_none`) · `timings.json` · `transport.json` · `quality.json`

Note: this run used the pre-fix poll loop (202-while-running logged as `poll-non200`); the driver was corrected before runs 21-26. `submitToFirstEventSec` therefore equals terminal time here; first event timestamp is 2026-11-17T16:37:05.991Z.
