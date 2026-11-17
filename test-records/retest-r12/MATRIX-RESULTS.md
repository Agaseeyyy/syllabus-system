# Flaw C matrix results (2026-11-16)

Environment: clone DB `syllabus_catalog_prod_clone_20261103`, draft
`cmweqs6rl0002u9senxnps20m` (IT 1211, 15 rows) unless noted. HTTP API only.
Provider changed mid-investigation by the user: early runs on
`wb/deepseek-v4.1-flash-sg` (relay), later runs on
`mistral/deepseek-v4-1-flash-1017` (direct `api.mistral.ai`). Results are not
directly comparable across the two models; the model is named per case where it
matters.

## C1 — Multiple selected books, exclusive ON, Weeks 5-6

Books: Packet Tracer `cmua6pvec021hfu8kj5qnmfaw`, Cisco data center
fundamentals `cmu1j0cma018b9g8k0cl0vf4b`, Routing & Switching
`cmu7buefd025n7q8k2gc8hutj`.

| Run | Job | Model | Terminal | Error / gap |
|---|---|---|---|---|
| 1 | `d12bcd8402a03b138c749032` | old | failed | exclusive guard: "A newly added weekly citation is outside the instructor-selected books." |
| 2 | `5a15415161fb94ea3bd17513` | old | failed | exactness: "The requested weekly citations could not all be matched..." |
| 3 | `16fae30f2ebd173ac8b87050` | new | failed | exclusive guard (same message) |
| 4 | `cef4e2bcbc190f6df9c6505a` | new | failed | exactness |
| 5 | `711c91a9515ecdf59e33b1ae` | new | failed | exactness; trace: 3 citations, 2 sources; Cisco data center dropped |

**Diagnosis (run 1/3):** the guard rejected the Routing & Switching line because
the model emitted `Routing &amp; Switching` while the prior cell used
`Routing & Switching`. The registry could not resolve the entity variant
(`bookId: null`), so the guard treated the selected, already-cited book as a new
unselected source. This was a **false positive**; fixed in `d8ca9f19`
(entity-aware matching) with a guard-level regression.

**Diagnosis (run 5):** after the entity fix the guard passes. The assessor
supports Routing & Switching and Packet Tracer but not Cisco data center
fundamentals for Weeks 5-6; the planner drops it and the exactness check refuses
the edit. `requested_addition_count_unmet` is reported. This is an **honest
refusal**: the third selected book has no supporting evidence edge for the row.

**Verdict:** honest refusal for the unsupported third book; one real false
positive found and fixed.

## C2 — `exclusiveBooks: false`, auto/full

| Run | Job | Terminal | Error |
|---|---|---|---|
| 1 | `8fff954a9e6073d0d9a08361` | failed | provider cooldown (transport, not generation) |
| 2 | `54fd062945371c7b54c6bec5` | failed | provider cooldown (transport) |
| 3 | `853c16b9828d323d0f45da6e` | failed | "The additional-reference selection exceeds the book limits..." |

Run 3 events: citation plan 6 complete / 3 without support / 7 uncovered;
`campus_minimum_unmet_or_unresolved`; 64 evidence pairs. The model's
additional-reference view selection exceeded the 15-book / 5-supplementary
limits. This is an **honest capacity refusal**; no proposal was saved.

**Verdict:** honest capacity refusal. The exclusive-OFF contrast could not be
observed end-to-end because the run refused before producing a proposal.

## C3 — Replace

| Run | Job | Terminal | Error |
|---|---|---|---|
| 1 | `659825e87c93b04a25ffdac9` | failed | campus minimum: "A reference replacement with 5 would not satisfy it..." |
| 2 | `946aaa0c963ece1d17d661b1` | failed | same campus-minimum refusal |
| 3 | `f7c5b3b2f918254f76cf6853` | failed | exactness: 0 complete / 1 without support / 1 uncovered |

Runs 1-2 were a **false refusal**: `parseRequestedReferenceCount` read
"Week 5 references" as "5 references" and applied the bibliography replacement
policy to a cell-scoped replace. Fixed in `7a50f9ed` (week-label lookbehind +
range guard) with regressions.

Run 3 (after the parser fix) is an **honest refusal**: the selected Cisco data
center fundamentals was assessed as unsupported for the Week 5 topic.

**Verdict:** one real false refusal found and fixed; the remaining refusal is
honest.

## C4 — Remove

- Job `6f8579aecbb9da99f56475de`, **done**.
- Durable proposal `prop_fd5b0a681db80cb5619cd8d1`, PROPOSED.
- One `replace_text` on the Weeks 5-6 references cell (`rowId
  7f4741a1-3deb-40c0-9b53-84c7c543a6d9`): keeps Routing & Switching, removes
  Packet Tracer entirely.
- `referenceMapping` status `complete` with one source; `selectionSummary`
  shows Packet Tracer with no remaining uses.
- Draft drift: 0.

**Verdict:** PASS.

## C5 — Multi-row / multi-week

Covered by C1 (Weeks 5-6) and C9 (Weeks 5-9). C9 succeeded with a single row
spanning a multi-week range; C1 exercised a two-week range but refused on the
unsupported third book.

**Verdict:** multi-week range exercised; C9 PASS.

## C6 — Bibliography mode

True `sourceMembership !== "weekly"` is **not exercisable on these fixtures**:
the clone has one template (`CCS official test mappings`) and its only
reference section has `referencePurpose: "additional"`, so
`allowsIndependentWeeklySources` always returns true.

Closest case: bibliography-only scope (`includeKeys:
["suggested_additional_references"]`), instruction "Add the selected book to
the Suggested Additional References.", book Cisco data center fundamentals.

- Job `4d66a0dd6f580dd8e14837a5`, **done**.
- Proposal `prop_13df08f3eca5294090e58d16`, PROPOSED.
- One `insert_text` appending the canonical Cisco data center fundamentals
  citation with an italic title; existing entries preserved.
- `selectionSummary`: `finalStatus: "in_reference_list"`,
  `uses: [{ kind: "reference_list", inBibliography: true }]`.

**Verdict:** PASS for the bibliography-only scope; true bibliography mode
UNTESTED (template limitation, not a code claim).

## C7 — Apply / accept end-to-end

Applied the C4 proposal `prop_fd5b0a681db80cb5619cd8d1`:

- `POST /api/v1/syllabus/cmweqs6rl0002u9senxnps20m/ai-updates/prop_fd5b0a681db80cb5619cd8d1/apply`
  with `{ "groupIds": ["group_1"] }` → HTTP 200, "AI update applied successfully".
- Proposal status `APPLIED`, `appliedGroupIds: ["group_1"]`.
- Receipt: `learning_plan` REFINE, modifiedCount 1, appliedGroupsCount 1.
- Changed cells: only the target row's `references` and its derived
  `_referenceMapping`. No other cell changed.
- Draft restored afterwards to the exact pre-test `contents` and `updatedAt`
  (`2026-11-15T04:52:23.033Z`); contents match the baseline byte-for-byte.

**Verdict:** PASS.

## C8 — Web source alongside a catalog book

Instruction: "Add the selected book and a verified web source about VLAN
troubleshooting to Weeks 5-6 of the Learning Plan." Book: Cisco data center
fundamentals.

- Job `fb91a3c4c3fdf0e09ca89799`, failed.
- Citation plan: 0 complete / 0 partial / 0 without support / 13 uncovered;
  13 campus + 13 backup searches; 13 evidence pairs.
- `campus_minimum_unmet_or_unresolved`; selected-book drop message: "the request
  produced no new reference entry, so nothing was saved... no unverified
  citation was inserted."

**Verdict:** honest refusal; no unverified web citation was inserted. The web
source was not exercised successfully.

## C9 — Campus-minimum across drafts

Sibling draft `cmwhd5bsz0000nysekudhr3ec` (8 rows, 14 bibliography lines, 0
weekly citations), toggled in with the guarded two-row transaction and restored
afterwards (main active, sibling archived).

- Job `fc4c22f718ba65e22a0337d0`, **done**.
- Proposal `prop_1faa6fc1dca86eeb896fc64f`, PROPOSED.
- One `insert_text` adding Packet Tracer to the Weeks 5-9 references cell
  (`rowId db58d4c2-3264-404a-9e60-8dfbcd55ab78`).
- Citation plan: 1 complete / 0 partial / 0 without support / 0 uncovered.
- Events: `campus_minimum_unmet_or_unresolved,
  recent_minimum_unmet_or_unresolved` at the bibliography level; the weekly
  citation was still added because the assessor supported it.
- Sibling contents unchanged vs snapshot: true.

**Verdict:** PASS for the weekly add on a second draft; the campus/recent gaps
are reported honestly and did not block a supported weekly citation.

## Summary

| Case | Verdict |
|---|---|
| C1 multiple books, exclusive ON | honest refusal (third book unsupported); entity false positive fixed |
| C2 exclusive OFF, auto/full | honest capacity refusal |
| C3 replace | false refusal fixed; remaining refusal honest |
| C4 remove | PASS |
| C5 multi-week | PASS (C9) |
| C6 bibliography mode | bibliography-only scope PASS; true mode untested (template) |
| C7 apply | PASS |
| C8 web + book | honest refusal; no unverified web citation |
| C9 campus minimum, sibling | PASS for the weekly add; gaps reported honestly |
