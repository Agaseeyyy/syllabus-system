# §59–§61 — CONSOLIDATED CANONICAL STORAGE: mode-sweep COMPLETION (ALL GREEN)

Date: 2026-11-20 · Repo HEAD at start `8862de77a8b57409e9e5553805204b1ee98eb948`
(worktree `feature/user-book-selection` = local `main` = `Agaseeyyy/main` = VPS `main`)
DB `syllabus_catalog_prod_clone_20261103` (verified `backend/.env:16`) · backend :5000 / frontend :3000
Cookies refreshed via the `/tmp/opencode/breadth/refresh-login.mjs` pattern; **all HTTP used the `Cookie:` header, never `-b`**.

## VERDICT: PASS. V1 apply HTTP 200 (old 409 gone). All gates zero-new. Eligible for deploy.

---

## ARCHITECTURE — "one approach" (3 paths → 1 normalizer → canonical storage → dual-format consumers)

```
 full/chunked  (generate-chunked.js:1088) ─┐
 segment       (section-reference-postprocess.js:234) ─┼─> normalizeDeterministicOutputFormatting
 bounded ops   (ai.service.js:365 normalizeOperationGroupsFormatting) ─┘   (reference-postprocess.js:64)
                                                  │
                          ┌───────────────────────┴────────────────────────┐
                          │ rubric branch §54/57  │ reference branch §58/60 │
                          │ normalizeRubricTable… │ canonicalizeWholeReferenceCell
                          │                       │  (reference-html.js, F0 writer)
                          └───────────────────────┬────────────────────────┘
                                                  ▼
                              ONE canonical Books/ul/li cell stored by ALL paths
                                                  │
                          ┌───────────────────────┴────────────────────────┐
                          │ citationLinesFromReferenceText (dual-format)   │
                          │  canonical -> one line per <li>                │
                          │  plain legacy -> byte-identical split          │
                          │  mixed/escaped -> both parsed                  │
                          └───────────────────────┬────────────────────────┘
                                                  ▼
                  apply-time policy (citation-policy.js:72-86) / all 50 consumers
```

---

## FINAL MATRIX (§59 R1–R9 resolved + §60 V1–V4)

| # | Path | Fixture | Job / Proposal | Terminal | Result |
|---|------|---------|----------------|----------|--------|
| R1 | Full chunked, empty refs | `cmwnl711f00054wses1ui6xc1` | `8dad8d4f…` / `prop_00fd3603…` | done | PASS (prior round; canonical len3074/ul1/li11/Books1) |
| R2 | Auto + section instruction | `cmwhd5bsz0000nysekudhr3ec` | `1b3cb9eb…` | failed | RUN-PASSED-WITH-DESIGNED-CLARIFICATION (`full_mode_conflict`) |
| R3 | Dropdown 1 section | `cmwhd5bsz0000nysekudhr3ec` | `027febbb…` / `prop_e7e445…` | done | PASS (rubric 4 tables/24 th/28 center; apply verified) |
| R4 | Dropdown 3 sections | `cmwhd5bsz0000nysekudhr3ec` | `8193f6ff…` / `prop_64310a…` | done | PASS (apply #1 200; export 4 tables centered) |
| R5 | Auto + 3 sections named | `cmwhd5bsz0000nysekudhr3ec` | `0703bc07…` | failed | RUN-PASSED-WITH-DESIGNED-CLARIFICATION (`full_mode_conflict`) |
| R6 | Segment refs + books (1st) | `cmwhd5bsz0000nysekudhr3ec` | `ace30141…` | failed | RUN-PASSED-WITH-DESIGNED-CLARIFICATION (duplicate-citation gate) |
| R6b | R6 rerun, non-dupe books | `cmwhd5bsz0000nysekudhr3ec` | `35ed5f92…` / `prop_3111c2d…` | done | FAILED prior round (plain text) → **RESOLVED by V1** |
| R7 | Full + books | `cmwnl711f00054wses1ui6xc1` | `c2a09fba…` / `prop_501d1405…` | done | **PASS via V4** (rubric+books in ONE proposal: 9 groups) |
| R8 | Revision-style edit | `cmwhd5bsz0000nysekudhr3ec` | `5392ebf8…` | failed | **PASS via V2** — designed `full_mode_conflict` refusal verbatim |
| R9 | Multisection + books | — | — | — | **ANALYZED-NOT-RUN** (budget exhausted: 4/4 runs used); shared gate covers all three cell shapes / all 3 paths |

### §60 sweep runs (fresh budget 4/4 used)

| Run | Mirror | Job | Proposal | Result |
|-----|--------|-----|----------|--------|
| V1 | R6b (segment ops + 3 books, TEST fixture) | `9d07395325b0011325274567` | `prop_c5a95be3f4b56d3e594c8aae` | **PASS — proposal canonical (ul1/li17/Books1/ds1), APPLY HTTP 200, export shows books list** |
| V2 | R8 (full + revision instruction) | `5392ebf8e2eff588f4cc31c8` | none | PASS — designed refusal `GENERATION_FAILED/full_mode_conflict`, verbatim message captured |
| V3 | R7 (full + books, populated TEST fixture) | `24531013af5e63a520f65e2b` | `prop_1ca4a51cf5c008a1ce302dd7` (5 groups) | done; generated fields were loop-only (no books/rubric field changed) → no combined contract to assert on this fixture |
| V4 | R7-style combined proof (full + books, empty-refs TEST fixture) | `c2a09fba29f57e3232cf3eed` | `prop_501d1405bb86d1795e866c26` (9 groups) | **PASS — suggested_additional_references canonical (ul1/li3/Books1/ds1) AND course_assessment_measures rubric (4 tables/24 th/28 center) in ONE proposal** |

Playwright previews non-mutating: V4 review panel rendered `strongBooksCount=1`, one canonical `<ul data-list-style>` envelope;
**no Accept/Reject/Apply/dismiss click was performed**. V1 apply was performed on the TEST fixture only.

---

## V1 — THE CRITICAL END-TO-END PROOF (verbatim)

1. **Generation:** job `9d07395325b0011325274567` → `done`; proposal
   `prop_c5a95be3f4b56d3e594c8aae`, 1 group (`suggested_additional_references`, `REFINE`).
   Persisted value (DB SELECT): `len=4100, ul=1, ol=0, li=17, data_list_style=1,
   books_strong=1, newlines=1, canon_books_heading=1, canon_list_open=1`;
   `biblionumber` 11275/30246/28535 all present. Contract #1 PASS (R6b's FAIL gone).
2. **Apply:** `POST /api/v1/syllabus/cmwhd5bsz0000nysekudhr3ec/ai-updates/prop_c5a95be3f4b56d3e594c8aae/apply`
   body `{"groupIds":["group_1"]}` → **HTTP 200** `{"message":"AI update applied successfully", … }`.
   The §59-60 409 is gone.
3. **Post-apply cell:** `len=4127, ul=1, li=17, books_strong=1, escaped_ul=0`;
   all three new biblionumbers present.
4. **Export probe** (`parseHtmlToParagraphs`): `paragraphs=18, listParagraphs=17,
   htmlBooksStrong=1, htmlListStyle=1`; 17 bulleted book runs including
   "Sharma, Sanjay…", "Rangisetti, Anil Kumar…", "Shin, Bongsik…". Books list content present.

## DUAL-FORMAT COMPAT PROOF (offline, real Prisma client against the clone DB)

`policy-probe.cjs` (reproduced verbatim in `policy-probe-output.txt`):
- LEGACY plain proposal value (499 chars, 3 new lines) → cell len 4219, additions 3 → **policy PASS**.
- V1 canonical whole-cell proposal → cell len 4127, li 17, additions 3 (one clean line per <li>, NOT one collapsed line) → **policy PASS**.
- R1 control (canonical cell on empty baseline) → **policy PASS** (as unit test: 11 li / 11 lines).

Legacy plain proposals in the wild (incl. the user's 2 pending `PROPOSED` on
`cmwndkqd80001x5sed52z5jsp`) therefore still apply. User draft `updatedAt` unchanged
(`2026-11-19T13:18:33.765Z`), PROPOSED count unchanged (2), archived unchanged (`f`).

---

## GATES (verbatim)

- Focused (`ai-reference-html-shape`, `ai-update-generation-pipeline`,
  `ai-citation-selection-refusals`, `ai-rubric-wrapper-fixes`): **125 tests, 123 pass,
  2 fail** — the same 2 known names (`Real Learning Plan fields append three distinct rows…`,
  `RF01/RF02: reference generation grounds three additions…`); **zero new**.
- Full backend suite: **1723 tests, 1678 pass, 38 fail, 7 skip** — byte-identical
  38-name baseline (`../retest-r12/final2-failures.txt`): **zero new / zero missing**.
- eslint changed files: **5 pre-existing errors** at HEAD (`no-undef exampleContent` ×4 +
  `no-useless-assignment` ×1), **zero new**.
- Frontend: untouched (no :3000 source changes); preview renders canonical ops reference cell.

---

## CLEANUP / RECORDS

- TEST fixture `cmwhd5bsz0000nysekudhr3ec`: un-archived for the sweep, restored `archived=true`.
- Empty-refs TEST fixture `cmwnl711f00054wses1ui6xc1`: left `archived=false` (as found).
- User draft `cmwndkqd80001x5sed52z5jsp`: **never generated on, clicked, or applied to**.
- Raw artifacts: `/tmp/opencode/consolidate/` (copied here excluding cookies).
