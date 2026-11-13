# Book Selection — Live Browser Test Plan

**Goal:** find the remaining gaps in instructor source selection by driving the real
UI in a real browser. Focus: what happens when an instructor has selected books and
generates a syllabus.

**Branch under test:** `feature/user-book-selection` (worktree
`/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`).

---

## Fixtures (current — created by the user Nov 13)

| Course | Draft ID | Template | Course description |
|---|---|---|---|
| IT 101 Introduction to Computing | `cmweqphg30001u9seyysrzc3i` | CCS official test mappings | ✅ |
| IT 1211 Networking 2 | `cmweqs6rl0002u9senxnps20m` | CCS official test mappings | ✅ |

Both: DRAFT, 9/8 program outcomes selected, empty learning plan and Section VI,
1 placeholder outline row. Verified against `syllabus_catalog_prod_clone_20261103`.

**Never touch `cspc_sam`.** Guard every DB script with `SELECT current_database()`.

**Login:** `qa-instructor@cspc.edu.ph` / `QAPassword123!`

Editor URL: `http://localhost:3000/instructors/syllabi-list/<draftId>?mode=edit`

---

## Suggested books (verified to exist, with real evidence)

Evidence matters: a book with no description/TOC can never be assessed as
supporting a week. Pick books with `desc:` characters.

### IT 101 — Introduction to Computing
| Purpose | Book | ID | Evidence |
|---|---|---|---|
| Strong topical fit | Spreadsheets for Librarians (2021) | `cmvyg8d4303v4hk8kx2ealzti` | desc 1179 |
| Strong topical fit | Basics of word processing for thesis writing | `cmuvx1htr016hpy8k0thsb55i` | desc 1447 |
| Weak / likely refused | Museums of Computing (2026) | `cmvehvg8r047yst8k28mmz2c6` | desc 0 |

### IT 1211 — Networking 2
| Purpose | Book | ID | Evidence |
|---|---|---|---|
| Strong topical fit | Cisco Packet Tracer Implementation: Building and Configuring | `cmua6pvec021hfu8kj5qnmfaw` | desc 4946 |
| Strong topical fit | Routing & Switching | `cmu7buefd025n7q8k2gc8hutj` | desc 1234 |
| Strong topical fit | Cisco data center fundamentals | `cmu1j0cma018b9g8k0cl0vf4b` | desc 1823 |
| Weak / likely refused | Automation Network Selection | `cmtyr3n3r01hz0g8kgqrjd9c4` | desc 605 |

Search by title in the Books tab; do not hard-code IDs in the UI flow.

---

## Scenarios

Run in this order. Each must be recorded with everything needed to reproduce it.

### A. Selection mechanics (no generation cost)
1. **A1** — Search a title, **Add source**. Card appears, count updates, shelf
   location renders if present, `View` link is valid.
2. **A2** — Add 3 books. Summary shows `Sources for this draft (3)`.
3. **A3** — Remove one via the × icon button. Count drops to 2.
4. **A4** — Reload the page. Sources survive (sessionStorage).
5. **A5** — **Clear**. All sources gone, block disappears.
6. **A6** — Catalog filter (icon-only filter button): tick a source tag, confirm
   results narrow, clear it.
7. **A7** — Toggle **"Cite only my selected sources"**, reload, confirm it persists.
   Hover the ⓘ and confirm the tooltip text renders.
8. **A8** — Confirm **Add source writes nothing to the draft** — Section VI and the
   learning plan must be untouched before generation.

### B. Generation with selected books

Use IT 101 first, then repeat the key cases on IT 1211.

| Case | Scope | Prompt | Book(s) selected | What it tests |
|---|---|---|---|---|
| **B1** | Auto | *(blank)* | Spreadsheets for Librarians | Baseline: does a selected book reach the weeks it fits? |
| **B2** | Auto | *(blank)* | Spreadsheets for Librarians + Basics of word processing | Two related sources, the original motivating bug (office/productivity week with no citation). |
| **B3** | Auto | *(blank)* | Museums of Computing (desc 0) | A selected book with no evidence must be **refused**, not forced in. |
| **B4** | Auto | `Use APA format for the references in both the Learning Plan and Suggested Additional References. Keep the same sources and all other content unchanged.` | Spreadsheets for Librarians | *(reused from report P001)* Selected book must survive a formatting-only instruction. |
| **B5** | Auto | `Add at least 2 new verified Python programming references to Suggested Additional References. Preserve all existing entries and the separate Tools list. Do not add duplicates or invent references.` | Basics of word processing | Does an explicit "add references" instruction conflict with, or duplicate, a selected source? |
| **B6** | Auto | `Regenerate only the Learning Plan for the existing course and CO1 and CO2. Keep the 18-week term and CARE weeks 9 and 18. Preserve every other section exactly.` | Spreadsheets for Librarians | *(reused from report P109)* Plan-only regeneration with a source selected. |
| **B7** | Auto | `Ensure all course references and weekly readings are published in 2018 or later. Integrate the library reference books into the laboratory schedule.` | Basics of word processing (2026) + a pre-2018 book if findable | Year floor vs. a selected book. A drop must be **reported with the correct reason**. |

### C. Scoped generation (selected few sections)

Set scope badges via the scope selector, then generate.

| Case | Scope | Prompt | Books | What it tests |
|---|---|---|---|---|
| **C1** | `learning_plan` + `course_outline` only | *(blank)* | Spreadsheets for Librarians | Plan regenerates, Section VI out of scope. |
| **C2** | `suggested_additional_references` only | *(blank)* | Spreadsheets for Librarians | Bibliography-only. Selected book should land in Section VI. |
| **C3** | `learning_plan` + `suggested_additional_references` | *(blank)* | Spreadsheets for Librarians | The section-scope seeding path. |
| **C4** | `course_outcomes` + `course_outline` | *(blank)* | Spreadsheets for Librarians | No plan, no references in scope — expect **no citations**. |
| **C5** | `suggested_additional_references` | `Change only the first row Time Frame to January-May. Preserve all other content.` | Spreadsheets for Librarians | *(reused from report P118)* References-scoped run driven by an unrelated prompt. |

### D. Exclusive mode — **the main unverified feature**

| Case | Scope | Prompt | Books | Expected |
|---|---|---|---|---|
| **D1** | Auto | *(blank)* | 3 networking books (IT 1211), checkbox **ON** | Every cited book is one of the 3. No fourth book anywhere. Weeks none of them support stay **uncited**. |
| **D2** | Auto | *(blank)* | Same 3, checkbox **OFF** | Other catalog books may appear. The contrast with D1 is the proof. |
| **D3** | Auto | *(blank)* | 1 book that does NOT fit the course (e.g. Spreadsheets for Librarians on IT 1211), checkbox **ON** | The strict assessor refuses it; the syllabus generates with no citations. Selection must not bypass the assessor. |
| **D4** | Auto | `Add more references from the books I selected.` | 3 books, checkbox **ON** | Reference-only + exclusive. A `422 no reviewable changes` is **correct** if already listed. |

### E. Edge cases
| Case | Setup | Expected |
|---|---|---|
| **E1** | No books selected, Auto, blank prompt | Unchanged behavior — the model's own catalog search still works. Control run. |
| **E2** | Select 3 books but generate with **no** section in scope | Should refuse/ask, not silently do nothing. |
| **E3** | Select a book twice (search again, add same book) | No duplicate card; count unchanged. |

---

## What counts as a bug vs. known behavior

**Real bugs** — report these:
- A selected book with strong evidence is cited *nowhere*, with no event explaining
  the drop.
- A non-selected book is cited while exclusive mode is ON.
- `priorityEvent` never fires on a run that should prioritize.
- Add source writes into the draft before generation.
- Events swallowed or contradicted by the final state.
- A week cited with a book whose evidence plainly does not support it.

**Not bugs** — do not report:
- A selected book is refused because its description doesn't support the week.
  That is the strict assessor working.
- `Course description is required` — instructor-supplied setup, out of scope.
- Template column-mapping errors on old drafts — separate issue.
- `422 no reviewable changes` when the source is already listed — dedupe working.

---

## Report format

Write to `BOOK-SELECTION-TEST-REPORT.md` in the worktree root. For **every case**:

```
### B2 — two productivity sources, Auto, blank prompt
- Draft:     cmweqphg30001u9seyysrzc3i (IT 101)
- Scope:     Auto
- Prompt:    (blank)
- Books:     Spreadsheets for Librarians (cmvyg8d4303v4hk8kx2ealzti)
             Basics of word processing for thesis writing (cmuvx1htr016hpy8k0thsb55i)
- Exclusive: no
- Result:    done in 142s
- Events:    prioritization, assessment, repair...
- Section VI: 2 entries, both selected books
- Weekly:    weeks 1,3,5 cite Spreadsheets...; weeks 2,4 cite Basics...
- Verdict:   PASS / FAIL / PARTIAL
- Notes:     ...
- Artefact:  /tmp/opencode/... screenshot + proposal json
```

Also include:
1. A summary table: case → verdict.
2. A section listing **every genuine bug found**, each with the reproduction steps.
3. A section listing **things that looked wrong but are correct behavior**, and why.
4. Exact prompts used, verbatim, so the report is replayable.
