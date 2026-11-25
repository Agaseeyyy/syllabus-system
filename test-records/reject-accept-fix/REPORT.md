# §120 — reject→accept atomic citation cascade (2026-11-25)

**One revertible code commit `9a8ea1d8`** (`fix(ai): drop declined topic's citation and bibliography line atomically`) on `fix/concept-match-judge-tier`, based on converged `c9be6930`. Docs commit follows. Backend-only; `shared/`, frontend, templates, schema, `ai_config`, migration and user drafts untouched. DB `syllabus_catalog_prod_clone_20261103`. All live work on fresh disposable clones; source `cmwvcqtcn0006znsec2uchrwh` SHA-256 verified unchanged before/after every clone (`clone.cjs` receipts). Harness and receipts: this folder.

## Root cause (confirmed by live repro)

`backend/src/modules/ai/references/topic-citation-state.js:55` (`materializeCitationState`) threw the 409 when a field-level rejection left a cited row's `content_area` at its baseline value while the accepted `references` cell still carried the proposal's `citationCellHash`. The mapping binds `planned.topicHash` to the *proposed* topic; cell matches, topic does not → guard fires and aborts the whole apply (contents + receipt). The guard's own message asks to "Accept the matching topics, citations and bibliography together" — a declined topic is not a joint acceptance.

Pre-fix repro (production `:5000`, pre-restart code): fresh clone `ra_reject_accept_2`, fill/rewrite-style proposal `prop_c444cbe6a7a47e2f83a1f06f` (job `789276f98def4f27391804ef`, 11 mappings), replay of Accept-all with field decisions `[{groupId:"group_1",rowIndex:1,field:"content_area",decision:"reject"}, …accept every other changed cell…]`:

```
RA2-PRE apply 409 {"success":false,"message":"Citation selection is stale or incomplete (selected topic differs from the cited topic). Accept the matching topics, citations and bibliography together, or regenerate the suggestion. Your saved content has not changed."}
RA2-PRE contentChanged false rows 12
```

Verbatim `RA2-PRE-apply-response.json`: HTTP 409, body exactly the message above, `contentChanged:false` — no content or receipt write.

Caveat on the firing row: on this draft, program standards managed values rewrite Week 1's *proposed* topic to a canonical shorter form, so the first conflict occurs on row 0 before the rejected row 1 is reached. Both the field-level reject replay and the exact 409 are reproduced; the row-level discriminator itself is pinned deterministically by the unit tests and by the three updated apply-contract scenarios below (planned = proposed topic, incoming = baseline topic).

## Fix (exact diff anchors)

- `topic-citation-state.js:9,12` — import `updateBibliographyText`; `materializeCitationState` takes optional `options = {}` (6th arg).
- `:14-25` — factor `bibliographyEntries`; build `baselineBibliography` line set from `baselineContents` so pre-existing entries are never withdrawn; `droppedLines` accumulator.
- `:61-80` — **declined-topic discriminator** immediately before the original `:81` conflict: `topicHash === topicSnapshotHash(previous?.[topicField]) && topicHash !== planned.topicHash`. On decline: revert `row[referencesField]` to the baseline cell, `delete row._referenceMapping`, collect each rendered citation that is a *new* bibliography line, push a drop record to `options.dropped`, and `continue`. A topic edited to a third value matches neither hash and still falls through to `:81` → 409.
- `:117-123` — after the main loop, remove only `droppedLines` from string bibliography sections via the existing `updateBibliographyText` (plain text and canonical HTML both byte-preserve all other lines and the Tools group).
- `:81` — the original guard is otherwise byte-identical (row identity, field name, divergent topic, course context, assessment scope, catalog/web evidence all intact).
- `ai-update-apply.service.js:437-444` — pass `{ dropped: droppedCitations }` into the materializer and surface `aggregatedDiff.droppedCitations` in the existing `diffSummary` / receipt (schema already `z.record(z.string(), z.unknown())`; no response-shape change). Dropped rows are absent from `citationMappings`, so `validateCitationCatalog` never checks a withdrawn citation.

## Tests

New: `backend/tests/ai-decline-citation-cascade.test.js` — 5 tests: (a) declined topic + new citation → cell reverted, no mapping, line removed, other line/row retained, collector reports once; (b) third-party topic → 409 retained, nothing touched; (c) full accept → unchanged install; (d) `assumed:true` diagnostic → identical cascade (flag-independent); (e) formatted `<ul>` bibliography → only the dropped `<li>` spliced, Tools group intact.

Updated: `backend/tests/ai-update-endpoints-and-versioning.test.js` — three scenarios that previously asserted 409 for a *declined baseline topic* now assert the atomic drop: `topic-rejected` (weekly/additional), `reject-topic` (v4 web snapshot), `rejected-topic` (bibliography policy). All other rejection scenarios (stale purpose/catalog/context, forged citation, missing evidence, bibliography rejection) keep their 409 assertions.

| Suite | Result |
|---|---|
| `ai-decline-citation-cascade` (new) | 5/5 pass |
| 12 focused suites (cascade, topic-contract, refusals, operation-references, endpoints/versioning, apply-stored-defaults, multibook partial-success, no-reviewable-changes, unified-chain, week-gap, topic-evidence §112 byte-pin, scaled-cap) | 310 tests, **302 pass / 8 pre-existing fail**; **zero new failures** (8 reproduced against HEAD with both changed files reverted) |
| eslint (4 changed files) | 0 |

No full backend suite (backend-only; `shared/` untouched).

## Live verification (fixed code on candidate `:5001`, flag `CITATION_ASSUME_CONTEXT=true`, same DB)

**(a) Accept all — `ra_reject_accept_2` / `prop_c444cbe6a7a47e2f83a1f06f`, mode `reject-two`** (`RA2-POST-apply-response.json`):

```
HTTP 200 — "AI update applied successfully"; appliedGroupIds ["group_1"]
rejected: rowIndex 0 and 1, field content_area
diffSummary.droppedCitations: 2 (rowIds 5ff6b2e2…, 240dec20…)
ROW 0  before.refs=""  after.refs=""   mapping=false  topic unchanged (baseline kept)
ROW 1  before.refs=""  after.refs=""   mapping=false  topic unchanged (baseline kept)
ROW 2  before.refs=""  after.refs="Indo-continental Academic Publishers. 2025. Full-Stack Web Development …"  mapping=true
ROW 3  before.refs=""  after.refs="Mehdia Ajana El Khaddar. 2021. Middleware Architecture. IntechOpen …"      mapping=true
```

**(b) Accept section — fresh `ra_reject_accept_3` / `prop_59c5fa4e2b7e4f29f5653351` (job `abbd8fb0…`), mode `reject-two-section`, `groupIds:["group_1"]`** (`RA3-POST-apply-response.json`):

```
HTTP 200 — "AI update applied successfully"; appliedGroupIds ["group_1"]
rejected: rowIndex 0 and 1; diffSummary.droppedCitations: 1 (row 1, MySQL Workshop citation)
ROW 0  after.refs="Stanley, Todd. 2022. A teacher's toolbox for gifted …"  mapping=true
ROW 1  after.refs=""  mapping=false   (declined topic → citation dropped)
ROW 2  after.refs="Deinum, Martin. 2021. Pro spring MVC with WebFlux. …"  mapping=true
proposal carries 8 assumed:true entries with assumeContext.enabled=true → cascade unchanged under the ON flag
```

**(c) Regression — fresh `ra_reject_accept_4` / `prop_9f9302517d148930954ad7aa`** (`RA4-REG2-apply-response.json`): with only the drifted Week-1 topic declined, HTTP 200, `droppedCitations: 1`, **10 of 12** cited rows installed with `_referenceMapping` (row 1 verbatim keeps its Node.js topic and citation). Plain all-accept on `ra_reject_accept_0` (`prop_4523c599ae78c04e785f678d`) was HTTP 200 pre-fix and the no-decision path is byte-unchanged. (Plain all-accept on the rewritten-topic clones still 409s on Week 1 because standards managed values rewrite that proposed topic — pre-existing, unrelated to this fix; recorded in `RA4-REG-apply-response.json`.)

## Deploy

Pending convergence: code commit `9a8ea1d8` → docs commit → `git fetch Agaseeyyy` → clean FF push to `Agaseeyyy/fix/concept-match-judge-tier` and `Agaseeyyy/main` (never force) → regular merge into local parent `main` preserving user work → restart production `:5000` from parent `backend/`, verify healthz 200 and `CITATION_ASSUME_CONTEXT=true` in the new process. Fill exact refs/PID below at deploy time.

## Rollback

`git revert 9a8ea1d8` restores the strict 409 on a declined topic and removes the new tests; docs commits may stay. No migration or data rollback.
