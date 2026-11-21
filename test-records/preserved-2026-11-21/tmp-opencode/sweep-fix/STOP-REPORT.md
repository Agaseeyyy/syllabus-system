# §59 SWEEP COMPLETION + OPERATIONS-PATH FIX — HALTED (contract 4 regression)

Date: 2026-11-19 · HEAD `8862de77a8b57409e9e5553805204b1ee98eb948` (worktree = main = remote = VPS)
DB `syllabus_catalog_prod_clone_20261103` (verified `backend/.env:16`) · backend :5000 / frontend :3000
Cookie: refreshed before every run via the `/tmp/opencode/breadth/refresh-login.mjs` pattern; **all HTTP used `Cookie:` header, never `-b`**.

## VERDICT: STOP RULE FIRED at V1 apply (contract 4). No fixes. No commits. No deploy.

The formatting gate fix worked at generation time (V1 proposal carried the canonical Books envelope),
but the canonicalized value **breaks the apply-time bibliography policy guard** on the operations path.
The original plain-text value applies cleanly. This is a regression introduced by the attempted fix,
so the change was reverted and the patch preserved as evidence.

## ATTEMPTED FIX (reverted; patch at `attempted-fix.patch`)

- `backend/src/modules/ai/generation/reference-postprocess.js`: added `normalizeOperationGroupsFormatting(groups, structure)` — a third call-site adapter routing `groups[].changes[].values[].value.text` through the SAME `normalizeDeterministicOutputFormatting` using `group.targetSection` as the field key and the identical §58 rubric/reference detectors.
- `backend/src/modules/ai/ai.service.js:362`: called it in `runAuthorizedUpdatePath` immediately after `finalizeScopedCitationGroups` and before `createProposal` (the symmetric finalization point of the full `generate-chunked.js:1088` and segment `section-reference-postprocess.js:234` call sites).
- `backend/tests/ai-rubric-wrapper-fixes.test.js`: 5 new §60 tests (real R6b text, rubric, prose byte-idempotence, double-pass idempotency, full/segment unchanged).

Offline gates (before revert): focused 46/46 + 77 (2 known) + 186 (3 known) = **zero new**; FULL backend 1721 tests / 1676 pass / **38 fail (byte-identical baseline, zero new / zero missing)** / 7 skip; eslint 5 pre-existing errors at HEAD, **zero new**.

## V1 LIVE RUN (generation budget: 1 of 4 used)

- Cookie refreshed; TEST fixture `cmwhd5bsz0000nysekudhr3ec` un-archived (fixture-state only; restored after).
- Mirror of R6b: `mode=segment`, `includeKeys=[suggested_additional_references]`, instruction verbatim "Suggest additional references using the selected books for this networking course.", the same 3 selected books, `exclusiveBooks=true`.
- Job `63081bcea64a1683a196e961` → `done`; proposal `prop_3c16f32e2b04589721404779`, 1 group, operation `REFINE`.
- Shape counts (verbatim, from persisted proposal via DB/API):
  `len=1043, ul=1, ol=0, li=3, data_list_style=1, books_strong=1, newlines=1, table=0, thead=0, th=0, center=0, canon_books_heading=1, canon_list_open=1, canon_item_open=3`.
  Aggregate: `books_fields=1, canonical_books_fields=1, plain_books_fields=0`. Contract #1 PASS (R6b's FAIL is gone).
- Playwright non-mutating check: the review panel does **not** render operations-shaped `changes.values[]` (pre-existing UI limitation: `use-draft-syllabus-ai.ts:69-70` passes the raw `{values:[...]}` object to the rich-text renderer). No Accept/Reject/Apply/dismiss clicked.

## CONTRACT 4 FAIL — APPLY 409 (verbatim)

`POST /api/v1/syllabus/cmwhd5bsz0000nysekudhr3ec/ai-updates/prop_3c16f32e2b04589721404779/apply`
body `{"groupIds":["group_1"]}` → **HTTP 409**
`{"success":false,"message":"A new bibliography entry violates the selected catalog policy or cannot be resolved. Select verified sources within the request constraints."}`

Source: `backend/src/modules/ai/references/citation-policy.js:86` via `ai-update-apply.service.js:428`.

### Offline A/B proof (identical group except the value text; real Prisma client)

| Value text | Post-apply cell | `citationLinesFromReferenceText` additions | Apply policy |
|---|---|---|---|
| Original R6b plain text (499 chars, `\n\n`) | 4246 chars | **3 clean citation lines**, each resolves to its selected book, all `meets=true` | **PASS** |
| Canonical Books HTML (1043 chars) | 5015 chars | **1 line** = `"<p style=…><span><strong>Books</strong></span></p><ul data-list-style=\"disc\" …` → UNRESOLVED | **FAIL 409** |

Control: R1's canonical cell from the FULL path (3074 chars) **PASSES** the same policy (11 clean citation lines) because it replaces an empty cell. The bounded path's `insert_text` **appends** canonical HTML onto a 13-reference plain-text cell; the mixed cell makes the extractor collapse the whole `<ul>` into one unresolvable line. Therefore the regression is specific to normalizing the bounded path's values before persistence.

## FINAL STATE

- Attempted fix **reverted** (`git checkout --` on the 3 files); patch preserved at `attempted-fix.patch`.
- TEST fixture restored `archived=true`; user draft `cmwndkqd80001x5sed52z5jsp` untouched (updatedAt still `2026-11-19T13:18:33.765Z`). Failed apply changed no draft content (`suggested_additional_references` still 3693 chars, no Sharma text). PROPOSED count 5→6 (V1 generation artifact, by design).
- V2 (R8), V3 (R7), V4 (R9): **NOT RUN** — STOP rule. Budget used 1 of 4.
- No commits, no push, no VPS deploy, no handoff §59/§60, no memory append (all gated on an all-green round).

## RECOMMENDATION FOR PARENT (not applied)

The shared gate cannot simply be applied to `changes.values[]` on the bounded path. A correct fix would also have to make the apply-time citation extractor/list handling canonical-HTML-aware for mixed appended cells (or normalize at apply-write time instead of proposal time) — that is a second, larger change and was explicitly out of scope ("no fixes" under the STOP rule).
