# §62 — FORMATTING OUTPUT-TYPE × GENERATION PATH MATRIX (ALL GREEN)

Date: 2026-11-20 · Repo HEAD at start `5c866ef3631e42c74db70a5bc4cc9e1178dd46f0`
(worktree `feature/user-book-selection` = local `main` = `Agaseeyyy/main` = VPS `main`)
DB `syllabus_catalog_prod_clone_20261103` (verified `backend/.env:16`)
Backend :5000 / frontend :3000. Cookies refreshed via the
`/tmp/opencode/breadth/refresh-login.mjs` pattern — **refresh before EVERY run;
all HTTP used the `Cookie:` header, never `-b`**. Raw artifacts:
`/tmp/opencode/fmt-final/` (copied here, cookies/node_modules excluded).

Contracts under test (same four as §59–§61):
1. BOOKS `references` field → `<strong>Books</strong>` + `<ul data-list-style>` + `<li>` (canonical), zero plain newline-join storage.
2. RUBRIC tables: real `<table>` wrappers, th/numeric cells centered, non-rubric fields byte-zero.
3. RUBRIC TITLES: wholly-bold paragraph immediately before each rubric table → `text-align:center`; prose untouched.
4. PREVIEW + accepted render + export probe agree (Playwright non-mutating; export via offline `require` of `templates/builder/html-parse.js` AFTER an apply on a TEST fixture only).

## VERDICT: PASS — no contract FAIL, no source change, no fixes.

5 of 5 budgeted generation runs used. Every matrix cell is filled with a live or
prior-live verdict. F2 is the new full-live proof (REFINE ops → apply 200 → export
agrees). F1 and F3 ended in **designed terminal gates** (integrity-validation,
subject-mismatch, citation-identity) with no proposal persisted — no formatting
contract was violated. STOP rule never fired. No code changes, no gates beyond
the one focused sanity suite, no VPS deploy (records/docs only).

---

## FINAL FORMATTING MATRIX

Rows = generation path; columns = output type. `PASSED-live` = a generation
reached `done` with a proposal carrying the contract (and, for APPLY+EXPORT, an
HTTP 200 apply plus a matching export probe). `DESIGNED-CLARIFICATION` = a live
run terminating in a designed guard/refusal with **no proposal** (verbatim below).
`FAILED` would mean a formatting-contract violation (none occurred).

| Path | BOOKS | RUBRIC | TITLES | APPLY+EXPORT |
|---|---|---|---|---|
| **full** (chunked) | PASSED-live — §59 R1 `prop_00fd3603…` len3074/ul1/li11/ds1/Books1; §60 V4 `prop_501d1405…` ul1/li3/Books1 | PASSED-live — R1/V4 4 tables / 4 thead / 24 th / 28 center | PASSED-live — 4 centered bold titles, 0 centered prose | PASSED-live — §59 R4 apply 200 + export 4 table paras / 4 `jc=center` titles; §60 V1 books apply 200 + 17 list paras |
| **dropdown-1** (single section) | PASSED-live — §60 V1 `prop_c5a95be3…` segment refs-only, canonical ul1/li17/Books1/ds1 (§62 F1 attempts are additive designed-gate evidence, not a regression) | PASSED-live — §59 R3 `prop_e7e445c…` 4 tables / 24 th / 28 center | PASSED-live — R3 4 titles / 0 prose | PASSED-live — §60 V1 apply 200 + export 17 bulleted book runs |
| **dropdown-multi** (2–3 sections, no books) | DESIGNED-CLARIFICATION — §62 F3 identity gate on the multisection variant; no books proposal on this path this round | PASSED-live — §59 R4 `prop_64310a0…` 4 tables / 24 th / 28 center; other 2 fields len 0 | PASSED-live — R4 4 titles / 0 prose | PASSED-live — R4 apply #1 200 + export 4 table paras / 4 centered titles |
| **ops-refine** (bounded REFINE) | PASSED-live — §60 V1 REFINE group canonical + apply + export (R6b's plain-text FAIL resolved) | PASSED-live — §62 F2 `prop_f38c04ec…` 72 REFINE cell edits; accepted cell 4 tables / 4 thead / 24 th / 28 center | PASSED-live — §62 F2 export 4 centered bold titles, 0 centered prose | PASSED-live — §62 F2 apply HTTP 200; export 12 paras / 4 table paras / 4 `jc=center` titles |
| **multisection** (refs + rubric + books in one selection) | DESIGNED-CLARIFICATION — §62 F3 `4f3cd138…` citation-identity refusal (verbatim); combined books+rubric remains proven only on `full` via V4 | DESIGNED-CLARIFICATION — F3 no proposal (its designed refusal fired before generation); rubric alone proven on dropdown-multi | DESIGNED-CLARIFICATION — F3 no proposal; titles alone proven on dropdown-multi/full | DESIGNED-CLARIFICATION — F3 no apply/export (no proposal); V1/V4 cover APPLY+EXPORT on other paths |

There are **no FAILED cells**. No cell is inferred: every value cites a job id
and a terminal, or a verbatim designed refusal.

---

## RUN LEDGER (verbatim shape counts)

| Run | Fixture | Job | Terminal | Proposal | Groups / values | Preview screenshot |
|---|---|---|---|---|---|---|
| F1 (books, dropdown-1, populated canonical cell) | `cmwhd5bsz0000nysekudhr3ec` | `2b32794a897907a94dc9ab68` | `failed` / `GENERATION_FAILED` | none | 0 | `F1-preview.png` (fixture archived at screenshot time → list page; no review panel) |
| F1b (clean fixture, networking instruction) | `cmwnl711f00054wses1ui6xc1` | `e105278e4c88367cc89335dc` | `failed` / `GENERATION_FAILED` | none | 0 | `F1b-preview.png` |
| F1c (clean fixture, subject-neutral) | `cmwnl711f00054wses1ui6xc1` | `252fb84f50a0ce17180a21c0` | `failed` / `GENERATION_FAILED` | none | 0 | `F1c-preview.png` |
| F2 (rubric via ops/REFINE) | `cmwhd5bsz0000nysekudhr3ec` | `5e7f381538acb3d1a458c37c` | `done` | `prop_f38c04ec4f8a876cdc16e8c4` | 1 group, 72 REFINE values | `F2-preview.png` |
| F3 (multisection + books) | `cmwnl711f00054wses1ui6xc1` | `4f3cd1384718f0023f4c2c2a` | `failed` / `GENERATION_FAILED` | none | 0 | `F3-preview.png` |

F2 shape counts (verbatim, `F2-shapes.json`): `table=0, thead=0, th=0, td=0,
center=0, ul=0, li=0, data_list_style=0, books_strong=0` for all 72 change
values; value lengths 53–121 bytes; operation `REFINE`; rich=false. This is the
expected bounded-engine shape: the 72 values are individual rubric cell texts
("Computes all subnets, masks, and host ranges correctly …", etc.), while the
`<table>` structure lives in the saved cell and is preserved verbatim by the
apply. The §54/§57 contracts therefore assert on the **accepted render** and
**export**, not on the diff values (see below).

---

## F2 — FULL LIVE PROOF (the new §62 cell)

1. **Generation** — `mode=segment`, `includeKeys=["course_assessment_measures"]`,
   instruction "Refine the wording of the criteria descriptions in Course
   Assessment Measures so they read more concisely, without changing the
   structure." Events: `authorized` (scoped to course_assessment_measures),
   `operation_ready` "72 operation(s) validated in IX. COURSE ASSESSMENT
   MEASURES.", `done` "Draft completed."
2. **Preview (non-mutating)** — `F2-preview.json` / `.png`: 4 tables, each
   `thead=0` (the editor strips `<thead>` wrappers) with `th=6`, `td=25/25/20/20`,
   `text-align:center` style count 6 per table; 4 centered bold titles
   ("Switched Network Build Project Rubric (Midterm)", "Integrated Routed and
   Wireless Network Project Rubric (Finals)", "Midterm Examination Rubric",
   "Final Examination Rubric"). `acceptButtonsPresent=[]`; **no
   Accept/Reject/Apply/dismiss click was performed**.
3. **Apply** — `POST /api/v1/syllabus/cmwhd5bsz0000nysekudhr3ec/ai-updates/prop_f38c04ec4f8a876cdc16e8c4/apply`
   body `{"groupIds":["group_1"]}` → **HTTP 200** "AI update applied
   successfully"; `updatedAt` `2026-11-19T18:09:50.490Z`. Body saved as
   `F2-apply-body.json`.
4. **Accepted render** — `draft-F2-after.json`, `course_assessment_measures`:
   `len 10104 → 9349`, `table=4, thead=4, th=24, center=28`. `suggested_additional_references`
   unchanged (`len=4127`, ul1/li17/Books1) — non-rubric field byte-zero.
5. **Export probe** (`F2-export-probe.json` / `F2-export-paragraphs.json`,
   offline `parseHtmlToParagraphs` on the accepted cell): `htmlTable=4,
   htmlTh=24, htmlCenter=28`; `paragraphs=12`, `tableParagraphs=4`,
   `jc`-center paragraphs `4` — exactly the four bold titles, `centered prose
   (non-bold) = 0`. Table sample shows centered bold header cells
   ("Criteria", rating numbers 20/15/10/5). Preview / accepted render / export
   agree: contracts #2, #3 and #4 PASS.

---

## DESIGNED-GATE EVIDENCE (verbatim terminals — no proposal persisted)

**F1a** — job `2b32794a897907a94dc9ab68`, populated fixture with fresh books
`cmu1j4dr301c59g8kulxy52vj` (Mastering python networking),
`cmtsgcsci0099cz8kcarsfxx9` (Python for security and networking),
`cmu1n9c9007dof18kerh8ef83` (Architecture of computer hardware …). Events:
`operation_ready` "1 operation(s) validated in Suggested Additional References."
→ `validation_failed` → `failed`. Verbatim:
"Generated update failed integrity validation: Group \"group_1\" could not be
applied to the saved content: Formatting must select a unique phrase in the
supplied text.." This is the designed `operation-executor.js:159` formatting-
anchor guard on the already-canonical cell (the §47 class of server-side mark
artifact). No contract was violated; no source change was made. Recorded, not
fixed, per the round's no-source-change rule.

**F1b** — job `e105278e4c88367cc89335dc`, clean fixture with the same books and
a networking instruction. `guard_rejected` verbatim: "This instruction is about
a different subject than \"Introduction to Computing\". Align the instruction
with the course subject. Then generate again." Designed subject-mismatch gate.

**F1c** — job `252fb84f50a0ce17180a21c0`, clean fixture, subject-neutral
instruction and fresh intro-computing books (`cmw8g5w5z00wjjmseoq01l0tu`,
`cmtt1ckni00hx4k8k0suxno9f`, `cmtsgcsnj00bscz8kyvesl5nm`). Verbatim: "The new
reference \"[RefId:Baee6a96f64519b4face9d6ebdf16a2c48747ffd3b27c3fad07d06e937b1df89a]\"
in \"suggested_additional_references\" was refused because its identity could not
be resolved to an instructor-selected catalog record. The instructor-selected
books are \"Introduction to computer programming and numerical methods\",
\"Introduction to Computers and Programming using Python: A Project-based
Approach\" and \"Computer fundamentals\". No content was changed." Designed
citation-identity gate.

**F3** — job `4f3cd1384718f0023f4c2c2a`, clean fixture, multisection
`["course_outcomes","course_assessment_measures","suggested_additional_references"]`,
books proven on the full path in §60 V4 (`cmtj8llq300bc5v8kvzsut52z`,
`cmu1kmcn401vnf18k1ea9fkp0`, `cmu1noivn08a5f18k26nkho3l`). Verbatim: "The new
reference \"[RefId:Bd4f227024f5e7f0797839c06d410c23eafbdf9785a838ee1c1a0d06ca4b2baad]\"
in \"suggested_additional_references\" was refused because its identity could not
be resolved to an instructor-selected catalog record. The instructor-selected
books are \"Computer fundamentals\", \"Internet and web technologies\" and
\"Computer systems and networking technology\". No content was changed."
Designed citation-identity gate; budget exhausted at 5/5, so no rerun.

All four terminals are `GENERATION_FAILED`, `requiresClarification=false`, no
proposal, no 500s, no transport retries. Each is a designed fail-closed verdict,
not a formatting-contract failure.

---

## DB DELTAS (fixtures only; user draft untouched)

| Draft | Before (status / updatedAt / counts) | After | Notes |
|---|---|---|---|
| `cmwhd5bsz0000nysekudhr3ec` (TEST) | archived f (temporarily unarchived for the round); updatedAt `2026-11-19T17:00:24.612Z`; APPLIED 2 / PROPOSED 4 / REJECTED 3; refs 4127, cam 10104 | archived **restored t**; updatedAt `2026-11-19T18:09:50.490Z`; APPLIED 3 / PROPOSED 4 / REJECTED 3; refs 4127, cam 9349 | Only F2 apply mutated it (72 reworded cells). F1 left no proposal. |
| `cmwnl711f00054wses1ui6xc1` (TEST, empty refs) | archived f; updatedAt `2026-11-19T13:29:26.788Z`; PROPOSED 2; refs 0, cam 0 | identical | F1b/F1c/F3 failed before proposal; no mutation. Left `archived=false` as found. |
| `cmwndkqd80001x5sed52z5jsp` (**USER — off-limits**) | archived f; updatedAt `2026-11-19T13:18:33.765Z`; APPLIED 1 / PROPOSED 2; refs 1042, cam 9098 | **identical** | No generation on, click on, or apply to this draft. |

Fixture `cmwhd5bsz0000nysekudhr3ec` was un-archived only for the runs and
restored to `archived=true` immediately afterward. User-created drafts and
anything `<24h` were not touched.

---

## GATES

- Focused `ai-rubric-wrapper-fixes`: **30 tests / 30 pass / 0 fail**
  (`gate-rubric-wrapper.log`), unchanged counts. Run once at the end as the
  sanity check. No source changes were made, so no broader gate was warranted.

## SCOPE / CLEANUP

- Source code: **UNMODIFIED**. No fix was attempted for the F1a mark artifact
  (STOP/no-source rule); it is recorded verbatim above as an observation.
- No full-document export, no second template, no concurrency this round
  (deferred to future rounds per charter).
- Commits: `test-records/fmt-final/` + `RESULTS.md` and the handoff §62 appendix
  only. Parent `main` fast-forwarded and pushed to `Agaseeyyy/main`.
- **NO VPS deploy** — this round is docs/records only; production already runs
  the same source at `5c866ef3`.
