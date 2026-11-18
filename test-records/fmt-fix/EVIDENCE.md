# §51 — deterministic output formatting: live evidence (2026-11-19)

DB verified first: `syllabus_catalog_prod_clone_20261103` (DATABASE_URL in `backend/.env`).
Backend restarted on the edited worktree (`:5000`), cookies refreshed via Playwright
instructor quick-login. Harness: `/tmp/opencode/breadth/fmt-fix/{runner,verify-cell,assert-shape,verify-rubric}.cjs`;
archived copy here. No applies; all results read from PROPOSAL payloads / operation replay.

## FIX A — references shape

Ground truth (SELECT): ITA 315 `cmwh9364l0000emsevbuas6vs`,
`suggested_additional_references` = 4316 chars, `<strong>Books</strong>` once,
FOUR `<ul>`s (Books + Professional Organizations + Scholarly Databases +
Research Tools), 17 `<li>`s; first list’s `</ul>` at byte offset 1504.
BSCS `cmwkp160n0008qwse55hqkmna` is the messy-HTML twin (2 lists, multi-span
`<li>`s, `margin-bottom:0.25pt;line-height:1.0375`).

Proposal → rendered cell obtained by replaying the proposal’s `document_operations`
group through the real `applyOperationGroup` with the template structure — no DB write.

| Run | Syllabus / book | Proposal | Invariants 1-5 + category preservation + D2/D3 |
|---|---|---|---|
| `A-ITA315-v2` | ITA 315 + Waring 2021 (`cmtsgctdc00i0cz8k6hv4iech`) | `prop_a056d3b10e98550d4d05a1b3` (`done`, 12.4s) | 1 PASS · 2 PASS (4 lists, 7 canonical items) · 3 PASS (6 books once, inside `<li>`) · 4 PASS `after.replace(addedItems,"") === before` (added 306 bytes) · 5 PASS (20→21 lines; hash changed; removing added item restores hash) · categories 3/3 byte-identical · D2/D3 clean |
| `A-BSCS` | BSCS + Verma 2023 (`cmu1j2t6d01al9g8kdbhbzzku`) | `prop_72e7e6bba22a45f4c86d0494` (`done`, 10.6s) | 1 PASS · 2 PASS (2 lists; added item canonical `<li><p style=…0pt/1><span>`) · 3 PASS (1 retained messy entry once) · 4 PASS (added 256 bytes; byte-zero elsewhere) · 5 PASS (5→6 lines; hash restored on removal) · category 1/1 byte-identical · D2/D3 clean |

Verbatim item from `A-ITA315-v2` (in the BOOKS list, after the retained Punch entry):
`…</span></p></li><li><p style="text-align:left;margin-top:0pt;margin-bottom:0pt;line-height:1"><span>Waring, M., Hedges, L. V., &amp; Ashley, L. D. (2021). <em>Research methods methodologies in education</em>. Sage Publications Ltd. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=29373…`

Note: the first ITA 315 replay (`prop_5898608ef8a0d548fa1dda26`) exposed the real
RC2 bug live — insertion targeted a BLOCK inside the cell, so the initial
`node`-scoped check missed the formatted cell and emitted a bare `<li>`. Fixed by
checking `target.owner.root` (`operation-text.js`); v2 is the post-fix replay.

### Control

`C-BLIS-control` (24 F3-BLIS-REF-like spec, BLIS `cmwkp1n7r000aqwsex95gwfzr`):
`status:"failed"`, `reasonCode:"CONSTRAINT_VIOLATION"`, no proposal; cell SELECTed
after run is **byte-identical** (4810 chars) to before. Verbatim: "The selected
Suggested Additional References section already contains seven populated book
entries; no empty reference cells exist in the selected scope. The request to
fill empty reference cells therefore has no editable empty target. …" — plain
text, no HTML/entities (D2/D3 clean).

## FIX B — rubric table alignment

Baseline SELECT: ITA 315 `course_assessment_measures` has 4 tables, 33
`text-align:center` (header rows + numeric bands; prose cells left/justify);
IT 4113 has 4 tables, 101 center; pipe-delimited template `exampleContent`,
`semantic.role:"rubric"`, `confirmed:true`. Generated artifact
`test-records/retest-r12/baseline.json` has 4 tables and **0** center.

| Evidence | Result |
|---|---|
| `B-RUBRIC-FULL-ITA315` (`prop_ac9e2bfdc2e8a5bef3879a4f`, `done`, `section_text`) | FULL generated cell: 24 `text-align:center`; first-row cells **2/2 centered**; numeric/score cells **16/16 centered**; prose descriptors untouched (client alignment refusal path avoided by content-only instruction) |
| Deterministic normalizer on committed generated artifact | 0 → **24** `text-align:center`, `changed:true` (unit-verified shape; covers `<table>` output) |
| Explicit-alignment instruction (`B-RUBRIC-ITA315`) | CORRECT GUARD, verbatim: "…requested centering of the header row and every numeric score cell requires paragraph alignment, which is not a supported AI operation (font family, font size, text color and alignment are unsupported). Available styles are bold, italic, underline and strike. The alignment must be applied in the document editor. …" — alignment is deterministic, never a model formatting operation |

`B-RUBRIC-ITA315-v2/v3` hit a transport failure ("LLM tool stream did not complete")
→ one retry, then `v4` (add-criterion) and `FULL` (replace-section) succeeded.

## Gates / counts

- Focused 165/165; new file 13/13; full backend 1688 tests / 1643 pass / **38 known
  failures (byte-identical to `final2-failures.txt`, zero new)** / 7 skip.
- eslint touched files: 0 new errors (1 pre-existing `no-useless-assignment` at
  `reference-postprocess.js:1586`, present at HEAD as `:1526` — verified via isolated lint of HEAD copy).
- PROPOSED 117 → 122 (+5 this session); APPLIED 9 / REJECTED 25 / SUPERSEDED 1 unchanged.
  No applies. Transport retries: 1.
