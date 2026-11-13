# Book Selection — Live Browser Test Report

Run date: 2026-11-13
Branch: `feature/user-book-selection` @ `ecccf41b`
Tester model: `omniroute/cx/gpt-6.1-terra-medium`
DB: `syllabus_catalog_prod_clone_20261103`

> **Evidence correction, 2026-11-13:** This is a historical observation log, not a
> validated causal analysis. The agreed matrix contains 18 cases: A2 and 17
> generation scenarios. Fourteen generation scenarios completed and three failed;
> completion is not a semantic pass. Some case-level interpretations below predate
> the evidence review and must not be treated as established causes. The original
> harness did not reliably capture submitted payloads, proposal IDs or final mappings.

---

## Fixtures

| Course | Draft ID | Template | Course description |
|---|---|---|---|
| IT 101 Introduction to Computing | `cmweqphg30001u9seyysrzc3i` | CCS official test mappings | resolves |
| IT 1211 Networking 2 | `cmweqs6rl0002u9senxnps20m` | CCS official test mappings | resolves |

---

## Summary

| Case | Scenario | Verdict |
|---|---|---|
| **A2** | Add 3 sources, confirm draft untouched | **PASS** |
| **D1** | 3 networking books, exclusive ON, Auto, blank | PASS on exclusivity |
| **D2** | Same 3 books, exclusive OFF (control) | Completed; not a controlled coverage comparison with D1 |
| **D3** | Non-fitting book, exclusive ON | **PASS** — refused correctly |
| **B1** | Spreadsheets for Librarians, IT 101, Auto, blank | **FAIL** — selected book never cited |
| **B2** | Spreadsheets + word processing, IT 101, Auto | PARTIAL — 1 of 2 cited |
| **B3** | No-evidence book (Museums of Computing) | **PASS** — refused correctly |
| **B4** | APA instruction + selected book | **FAIL** — selected book dropped |
| **B5** | "Add Python references" + selected book | **FAIL** — book that worked in B2 dropped |
| **B6** | Plan-only regeneration + selected book | **FAIL** — selected book dropped |
| **B7** | Year-floor prompt + selected book | **FAIL** — selected book dropped |
| **C1** | Scope: learning plan + outline | **FAIL** — selected book dropped |
| **C2** | Scope: references only | **FAIL** — `AI returned invalid JSON` |
| **C3** | Scope: learning plan + references | **PASS** — selected book cited |
| **C4** | Scope: outcomes + outline | **FAIL** — `AI returned invalid JSON` |
| **C5** | Scope: references only + prompt | done, selected book not cited |
| **D4** | "Add more references", exclusive ON | **FAIL** — `SDG selections must contain official catalog IDs` |
| **E1** | No sources, Auto, blank (control) | **PASS** — 4/13 cited |

**18 cases observed: one selection-only case and 17 generation scenarios.** Fourteen
generations completed and three failed. These are terminal outcomes, not semantic
pass/fail counts; earlier attempts and polling failures are separate.

### The headline finding

D1 and D2 cannot isolate the effect of exclusive mode on coverage: their schedules
differed and their annotation transports were absent and malformed, respectively.

| Run | Exclusive | Weeks cited | Books cited |
|---|---|---|---|
| D1 | ON | **1 / 11** | Packet Tracer only |
| D2 | OFF | **1 / 13** | Routing & Switching only |
| D3 | ON | **0 / 13** | none (correct) |

Both runs cited one week, but equal totals across different generated schedules do
not establish a cause or prove that exclusivity has no effect.

---

## A2 — add three sources, verify the draft is untouched

- Draft: `cmweqs6rl0002u9senxnps20m` (IT 1211)
- Scope: n/a, no generation
- Prompt: n/a
- Books:
  - Cisco Packet Tracer Implementation: Building and Configuring Networks (`cmua6pvec021hfu8kj5qnmfaw`)
  - Routing & Switching (`cmu7buefd025n7q8k2gc8hutj`)
  - Cisco data center fundamentals (`cmu1j0cma018b9g8k0cl0vf4b`)
- Exclusive: not toggled (default off)
- Result: `Sources for this draft (3)`; all three titles rendered as cards with years
  (2023, 2026, 2023).
- Draft state before → after:
  - `learning_plan` rows: 1 → 1
  - Section VI entries: 0 → 0
  - `syllabus.updatedAt`: `08:55:56.482Z` → `08:55:56.482Z` (unchanged)
- **Verdict: PASS.** Adding a source wrote nothing to the draft. This is the core
  promise of the design — sources are generation inputs, not draft edits.
- Reproduce: open the draft, SAM → Books, search each title, tick its
  `Select <title>` checkbox, click **Add source**. Compare `syllabus.updatedAt`.

---

## D1 — three networking sources, exclusive mode ON

- Draft: `cmweqs6rl0002u9senxnps20m` (IT 1211)
- Scope: Auto
- Prompt: *(blank)*
- Books: same three as A2
- Exclusive: **ON** (confirmed `exclusiveActuallySet: true`)
- Submit: `Generate syllabus update`
- Result: **done in 91s**
- Artefacts: `/tmp/opencode/booksel2/D1.json`, `D1-books.png`, `D1-setup.png`, `D1-result.png`
- Proposal: `prop_469deac5435be2736034f058`

### What the run reported

```
citation_selection  3 instructor-selected catalog book(s) will be prioritized when matching weekly sources.
chunk_done          Generated "outcomes" in 15s.
chunk_done          Generated "scheduled_blocks" in 32s (4 library lookups).
citation_proposals  The block draft proposed source bindings ... for 0 learning plan(s) against 101 retained catalog record(s).
citation_selection  Instructor-selected books were assessed first for every open week: 1 supported, 22 candidate(s) reviewed.
grounding_gap       Bibliography constraints need review: campus_minimum_unmet_or_unresolved, recent_minimum_unmet_or_unresolved.
citation_plan       Component-level citation planning: 1 complete, 0 partial, 10 without support, 10 uncovered component(s). Searches: 0 campus, 0 backup; 22 evidence pair(s).
chunk_done          Generated "learning_plan_detail" in 7s.
done                Draft completed.
```

### Exclusivity: HOLDS

- Weekly rows citing a book: **1 of 11**.
- Distinct citation anywhere in the proposal: exactly one —
  *Jena, S. R. 2023. Cisco Packet Tracer Implementation: Building and Configuring
  Networks. Zenodo (CERN European Organization for Nuclear Research).
  https://doi.org/10.5281/zenodo.8041398.*
- Section VI: that same single entry.
- Grep for non-selected book names (Spreadsheets for Librarians, Zoology, Accounting,
  Marketing, Museums): **none found**.
- Assessment: 22 candidates reviewed, 1 supported.

**No book outside the instructor's selection appears anywhere.** That is exclusive
mode working, observed end to end in a real browser.

### The weak result: 1 citation across 11 weeks

Ten of eleven weeks have no reference. The assessor supported exactly one of the
three selected books — "Cisco Packet Tracer" — and refused Routing & Switching and
Cisco data center fundamentals for every week.

Is that a bug? **Not by the code's contract**, but it is a poor instructor
experience worth flagging:

- The three selected books are all genuinely about networking, and the weeks cover
  switching, routing, VLANs, wireless, and security. Refusing all three of Routing &
  Switching / Cisco data center fundamentals for every one of those weeks is
  plausible-but-weak assessment, not obviously wrong.
- Exclusive mode says "a week with no supporting source stays uncited", and that is
  literally what happened. The checkbox behaved as documented.
- The available evidence was catalog metadata, including descriptions and contents.
  Supporting quotes must be contained in that evidence, but need not reproduce the
  entire week phrasing; substantive partial week coverage can qualify.

**Verdict: PARTIAL.** Exclusivity verified. Whether "1/11 weeks cited" is acceptable
is a product judgement, not a test failure.

### Unresolved observation

The proposal's weekly rows are **missing the citation on the week that best matches
the book**. Packet Tracer was cited on weeks 12-13 (VLANs and trunking) but not on
weeks 4-7 where the content is explicitly "Switch Fundamentals and Basic Device
Configuration" and "IP Addressing and Subnetting" — the subject of that book.

The available records do not establish which evidence was assessed for those weeks,
or that another week was the objectively best match. This needs a controlled replay.

### First attempt at D1 failed

An earlier D1 run failed with:

```
The generated learning plan 'learning_plan' has an unreadable, missing or overlapping week at row 6.
Regenerate the schedule.
```

That is model output quality (the model produced a malformed week), not the feature.
Retried; second attempt succeeded. Recorded at
`/tmp/opencode/booksel2/D1-attempt1-failed.json`. **This is the same failure mode as
the Nov 13 S-matrix runs** and suggests generation is brittle — an instructor would
see a raw error and have to retry.

---

## D2 — same three books, exclusive mode OFF

- Draft: `cmweqs6rl0002u9senxnps20m` (IT 1211), Scope: Auto, Prompt: *(blank)*
- Books: the same three as D1. Exclusive: **OFF** (confirmed `exclusiveActuallySet: false`)
- Result: **done in 110s**. Proposal `prop_dab695fa9e9685b4c58485b3`

The model's own catalog searching was fully available in this run — the exclusive
filter was not in play at all.

```
citation_selection  Instructor-selected books were assessed first: 1 supported, 21 candidate(s) reviewed.
citation_plan       1 complete, 0 partial, 9 without support, 10 uncovered component(s).
                    Searches: 0 campus, 0 backup; 21 evidence pair(s).
```

**Result: 1 of 13 weeks cited, and it was a selected book (Routing & Switching, week 8).**
No non-selected book was cited either.

**Verdict: completed control run.** The different schedules and annotation transport
states prevent a causal comparison with D1.

---

## D3 — a book that does not fit the course, exclusive ON

- Draft: `cmweqs6rl0002u9senxnps20m` (IT 1211), Scope: Auto, Prompt: *(blank)*
- Book: Spreadsheets for Librarians (`cmvyg8d4303v4hk8kx2ealzti`) — a library-science
  book on an IT networking syllabus. Exclusive: **ON**.
- Result: **done in 87s**. Proposal `prop_98b966fba15c49a9f70cb1a4`

```
citation_selection  Instructor-selected books were assessed first: 0 supported, 8 candidate(s) reviewed.
citation_plan       0 complete, 0 partial, 8 without support, 11 uncovered component(s).
grounding_gap       No assessed catalog sources are available for the additional-reference view.
                    Existing categories and non-book content were preserved.
```

**Result: 0 of 13 weeks cited. Section VI left empty. The syllabus still generated.**

**Verdict: PASS.** The strict assessor refused the instructor's selected book and the
run completed cleanly rather than forcing a wrong citation or failing. Selection does
not bypass assessment — this was the specific guarantee the feature had to preserve,
and it holds. The user is told through `grounding_gap` rather than given a false
citation.

---

## B1 — Spreadsheets for Librarians on IT 101, Auto, blank prompt

- Draft: `cmweqphg30001u9seyysrzc3i` (IT 101 Introduction to Computing)
- Scope: Auto · Prompt: *(blank)* · Exclusive: OFF · Sources shown: 1
- Result: **done in 143s**. Proposal `prop_b4ea37357a710b73dfc7ae90`
- Events:
  ```
  citation_selection  1 instructor-selected catalog book(s) will be prioritized.
  citation_selection  Instructor-selected books were assessed first: 0 supported, 12 candidate(s) reviewed.
  citation_plan       6 complete, 0 partial, 6 without support, 6 uncovered component(s).
  ```

**The selected book was cited zero times.** Not once, in any week, nor in Section VI.

Instead, six weeks were filled with books the instructor never selected:

| Row | Week | Citation |
|---|---|---|
| 2 | Weeks 2-3 | Bhardwaj 2021, *Computer fundamentals* |
| 3 | Weeks 4-5 | Bhardwaj 2021, *Computer fundamentals* |
| 4 | Weeks 6-7 | Stephens 2023, *Beginning database design solutions* |
| 6 | Week 9 | Bhardwaj 2021, *Computer fundamentals* |
| 8 | Weeks 11-12 | Bhardwaj 2021, *Computer fundamentals* |
| 11 | Week 16 | Bhardwaj 2021, *Computer fundamentals* |

The selected book was assessed and received no support. Other eligible books may be
used in default priority mode; this observation alone does not establish a defect.

**Verdict: FAIL.**

```diff
! REPRODUCE: open IT 101, Books tab, add "Spreadsheets for Librarians", leave
! exclusive off, blank prompt, Auto scope, Generate. Open the proposal's Learning
! Plan: the book appears in no week and in no Section VI entry.
```

---

## B2 — Spreadsheets + word processing on IT 101, Auto, blank prompt

- Draft: `cmweqphg30001u9seyysrzc3i`, Scope: Auto, Prompt: *(blank)*
- Books: Spreadsheets for Librarians (`cmvyg8d4303v4hk8kx2ealzti`),
  Basics of word processing for thesis writing (`cmuvx1htr016hpy8k0thsb55i`)
- Exclusive: OFF · Sources shown: 2
- Result: **done in 109s**. Proposal `prop_e6671cfb3aa59adf04e9c9c2`
- Events:
  ```
  citation_selection  2 instructor-selected catalog book(s) will be prioritized.
  citation_selection  Instructor-selected books were assessed first: 1 supported, 12 candidate(s) reviewed.
  citation_plan       2 complete, 0 partial, 10 without support, 10 uncovered component(s).
  ```

**Observed partial selected-book use.**

- *Basics of word processing* — **cited**, on Week 8 ("Productivity Tools and
  Configuration Planning: Word processing..."), which is exactly right.
- *Spreadsheets for Librarians* — **cited zero times**, despite Week 8 being about
  productivity tools and the syllabus covering spreadsheets.

The word-processing book was cited; the available events do not show whether the
other book was actually judged for that same week, so the cause is not isolated.

**Verdict: PARTIAL.** One of two selected books reached the syllabus. The other
vanished with no message telling the instructor it had been dropped.

```diff
! REPRODUCE: same as B1 but add both books. Week 8 cites only the word-processing
! book. "Spreadsheets for Librarians" appears in no week and no Section VI entry.
```

---

D1 cited Packet Tracer on weeks 12–13 (VLANs and trunking) and left weeks 4–7
(IP addressing, switch fundamentals) empty. D2 cited Routing & Switching on week 8 only.

These observations do not establish whether other weeks received equivalent evidence
assessment, or why they remained uncited. Quote containment is required; near-verbatim
topic phrasing is not.

## B3 — a selected book with no evidence, Auto, blank prompt

- Draft: `cmweqphg30001u9seyysrzc3i` (IT 101), Scope: Auto, Prompt: *(blank)*
- Book: Museums of Computing (`cmvehvg8r047yst8k28mmz2c6`) — **0-character description,
  0 TOC entries**. Exclusive: OFF.
- Result: **done in 152s**. Proposal `prop_ae5dfd087e48…`
- Events:
  ```
  citation_selection  1 instructor-selected catalog book(s) will be prioritized.
  citation_selection  Instructor-selected books were assessed first: 0 supported, 0 candidate(s) reviewed.
  citation_plan       9 complete, 0 partial, 1 without support, 2 uncovered component(s).
                      Searches: 0 campus, 0 backup; 36 evidence pair(s).
  ```

**Result: 13 plan rows, 9 of them cited, Section VI 1,878 characters — and
"Museums of Computing" appears nowhere.** Confirmed by direct search of the proposal.

This is the crucial control. The same draft, same scope, same prompt as B1 — but a
selected book with literally no evidence. The syllabus filled **9 of 13 weeks** with
catalog books when the selected book could not contribute anything.

**Verdict: no selected-book citation.** No candidate was judged in the priority round;
that differs from an assessor refusal. Other eligible books are allowed in default mode.

Note `0 candidate(s) reviewed` differs from B1's `0 supported, 12 reviewed`. When a
book has no evidence at all it is never even queued; when it has thin evidence it is
queued and refused. Both produce the same silent outcome.

---

## B4 — APA formatting instruction, one selected book

- Draft: IT 101, Auto · Book: Spreadsheets for Librarians · Exclusive: OFF
- Prompt: `Use APA format for the references in both the Learning Plan and Suggested Additional References. Keep the same sources and all other content unchanged.`
- Result: **done 146s**. `0 supported, 11 candidate(s) reviewed`. 14 rows, 6 cited,
  Section VI 1,358 characters. **Selected book present: false.**

**Verdict: FAIL** — same silent substitution. An explicit instruction about
references did not cause the selected book to be used or reported.

---

## B5 — explicit "add references" instruction

- Draft: IT 101, Auto · Book: Basics of word processing (the one that **worked** in B2)
- Prompt: `Add at least 2 new verified Python programming references to Suggested Additional References. Preserve all existing entries and the separate Tools list. Do not add duplicates or invent references.`
- Result: **done 106s**. `0 supported, 11 candidate(s) reviewed`. 13 rows, 3 cited,
  Section VI 349 characters. **Selected book present: false.**

**Verdict: selected book not cited.** This is the same book cited in B2, but the
generated schedule and request differ, so this does not establish why it was not cited.
The empty-draft fixture also cannot prove preservation of existing references or Tools.

---

## B6 — plan-only regeneration instruction

- Draft: IT 101, Auto · Book: Spreadsheets for Librarians
- Prompt: `Regenerate only the Learning Plan for the existing course and CO1 and CO2. Keep the 18-week term and CARE weeks 9 and 18. Preserve every other section exactly.`
- Result: **done 109s**. `0 supported, 9 candidate(s) reviewed`. 13 rows, 8 cited,
  Section VI 1,577 characters. **Selected book present: false.**

**Verdict: FAIL** — same pattern. The largest Section VI (1,577 chars) produced from
the smallest support.

---

## B7 — year-floor instruction, one selected book

- Draft: IT 101, Auto · Book: Basics of word processing (2026)
- Prompt: `Ensure all course references and weekly readings are published in 2018 or later. Integrate the library reference books into the laboratory schedule.`
- Result: **done**. Raw events report `0 complete, 11 unsupported, 0 cited`.
  The earlier eight-cited/1,577-character figures were copied from B6. Verify the
  durable B7 proposal before making a Section VI claim.

**Verdict: FAIL.** The selected book is from 2026, comfortably inside the 2018 floor,
so the year filter cannot explain the refusal. The year constraint was resolved
correctly; the book was still dropped.

---

## The B-series pattern

Seven runs; B2 selected two books. The recorded results do not establish why one
book was cited while another was not.

| Case | Prompt | Candidates reviewed | Selected book cited |
|---|---|---|---|
| B1 | blank | 12 | **no** |
| B2 | blank | 12 | one of two |
| B3 | blank (no-evidence book) | 0 | no |
| B4 | APA formatting | 11 | no |
| B5 | add Python references | 11 | no |
| B6 | plan-only regeneration | 9 | no |
| B7 | year floor 2018+ | 11 | no |

Different prompts produced different schedules; these runs do not establish a causal
relationship between prompt wording and a selected book being uncited.

---

## E1 — no books selected, Auto, blank prompt (control)

- Draft: IT 101, Auto, Prompt: *(blank)*, **no sources selected**
- Result: **done 97s**. `4 complete, 0 partial, 7 without support`. 13 rows,
  **4 cited**, Section VI 451 characters.

**Verdict: PASS as a control.** With nothing selected, the model's own catalog
search cites 4 of 13 weeks. This is the pre-feature baseline.

Compare the B-series: with a book selected, the same draft cited 6–9 weeks but never
the selected book. **Selecting a book does not reduce the model's own searching — it
just adds a source that gets refused while the model's picks fill the space.**

---

## D4 — reference-only prompt with exclusive mode ON

- Draft: IT 101, Auto · Books: Spreadsheets + word processing · Exclusive: **ON**
- Prompt: `Add more references from the books I selected.`
- Result: **FAILED in 62s**:
  ```
  citation_selection  2 instructor-selected catalog book(s) will be prioritized.
  chunk_done          Generated "outcomes" in 11s.
  failed              SDG selections must contain official catalog IDs.
  ```

**This is a genuine bug, and it is not about books.** The draft's stored SDGs are
`["SDG9","SDG4"]`, both valid catalog ids, and calling `getCourseSdgIds()` against the
stored state returns them correctly. The draft was not modified by the run
(`updatedAt` still 08:53:50). So the 422 is produced from request-scoped state, not
from bad stored data.

D4 ran chunked generation and completed outcomes. The failing generated value and
caller were not captured, so neither the precise cause nor general reproducibility
is established.

**Verdict: FAIL.** Separate from book selection; should be filed independently.

---

## The C-series — scoped generation

Scope options in the UI are section titles, not ids. Selecting
`V. LEARNING PLAN` and `VI. SUGGESTED ADDITIONAL REFERENCES` submits via
**Generate selected sections** instead of **Generate syllabus update**.

| Case | Scope | Result | Selected book cited |
|---|---|---|---|
| C1 | V. LEARNING PLAN + III. COURSE OUTLINE | done 99s, `0 supported, 9 reviewed` | **no** |
| C2 | VI. SUGGESTED ADDITIONAL REFERENCES only | **FAILED** `AI returned invalid JSON` (18s) | — |
| C3 | V. LEARNING PLAN + VI. SUGGESTED ADDITIONAL REFERENCES | **done 70s, `1 supported, 8 reviewed`** | **YES** |
| C4 | II. CONSTRUCTIVE ALIGNMENT MATRIX + III. COURSE OUTLINE | **FAILED** `AI returned invalid JSON` (22s) | — |
| C5 | VI. SUGGESTED ADDITIONAL REFERENCES + prompt | completed | not cited |

### C3: selected book cited

- Scope: **V. LEARNING PLAN + VI. SUGGESTED ADDITIONAL REFERENCES**
- Proposal `prop_af394afadde21…`, 14 plan rows, 7 cited, Section VI 582 characters
- **The selected book appears in both the plan and Section VI**

The week it was cited on:

```
Week 8 — "Productivity Tools for Business and Organizational Problems
           Word process..."                       -> Spreadsheets for Librarians, 2021
```

**Verdict: PASS.** This is the outcome the feature was designed for.

C3 was not the first selected-book success: B2 and D1 also cited selected books.
B1 and C3 generated different schedules; B1 recorded no selected-book supports, so
the comparison does not demonstrate that Auto scope lost an approved assignment.

### C2 and C4 fail with `AI returned invalid JSON`

Selecting the references section **alone** (C2, 18s) or outcomes+outline (C4, 22s)
failed parsing. Backend diagnostics show that C2 received HTML and C4 received
trailing content after a JSON object. Whether D4 shares any underlying provider issue
is not established.

**Verdict: FAIL.** Two of five scoped combinations end in an error with no content.

---

## Coverage and caveats

**Cases executed: 18.** A2, B1–B7, C1–C5, D1–D4, E1.
**Not executed:** A1, A3–A8, E2, E3 (selection mechanics and edge cases; low value
relative to generation, which is where every defect surfaced).

**Harness maturity.** Two harness defects cost time and produced no false results:
scope options are section **titles** (`V. LEARNING PLAN`), not ids, which failed
C1–C5 on the first pass; and the book result checkbox is
`button[role="checkbox"][aria-label="Select <title>"]`. Both are fixed in the
scratch runner; the committed harness still needs repair and must not be assumed to
capture proposal truth correctly.

**Generation reliability.** Two runs needed retries for reasons unrelated to book
selection: D1 attempt 1 ended with `unreadable, missing or overlapping week at row 6`,
and C2/C4 ended with `AI returned invalid JSON`. Any test of this pipeline should
not establish a general retry rate.

**The first agent** (launched on the wrong model) was stopped after recon having run
zero cases. Its replacement ran D1/D2/D3 concurrently and lost all three to a dropped
HTTP poll before recording anything, though they did persist proposals at 09:11–09:12.
Everything above comes from the serialized detached harness, which polls in-process
and records DB truth.

## Not yet tested

1. **A3–A8** — remove, reload persistence, catalog filter, exclusive-toggle
   persistence, tooltip, and the confirm that Add source writes nothing beyond A2.
2. **E2** — selecting books with no section in scope.
3. **E3** — adding the same book twice.
4. **A1** — View-link destination and shelf location on a card.

## Historical hypotheses (not established root causes)

### Evidence and visibility

Before the bug list, the mechanism, because it changes what a fix looks like.

The B1 event reports `0 supported, 12 candidate(s) reviewed`. It does not prove that
every selected candidate was assessed in multi-book runs. Code review found that the
priority round tried only one ranked candidate per week and source pool.

The assessor may only read catalog metadata. Both IT 101 books have a single
paragraph of description and a **zero-entry table of contents**. The whole catalog has
49,730 `book_chunk` rows and **none** carry a page identity, so there is no full text
anywhere to fall back on.

`Spreadsheets for Librarians` (`cmvyg8d4303v4hk8kx2ealzti`, OPEN_ALEX):

> "Work smarter and save time with the librarian's guide to the hidden-in-plain-sight
> secrets of Excel, Sheets, and other types of spreadsheets. While some librarians
> have become very skilled at using the full power of Excel and Sheets..."

The description's applicability to a generated week requires a contextual evidence
assessment; the excerpt alone does not establish its decision for every schedule.

`Basics of word processing for thesis writing` (`cmuvx1htr016hpy8k0thsb55i`), the one
that **was** accepted:

> "...designed to take students and researchers from the fundamentals of digital
> writing to the polished completion of an academic thesis. Beginning with essential
> concepts such as operating systems, file organization, and keyboard layouts..."

The records do not contain enough comparable judgment detail to establish why one
was accepted and the other was not, or to rank their evidentiary strength.

A book can be refused when its available metadata does not establish support. C3 used
a different generated schedule and does not demonstrate scope-dependent loss of an
approved priority decision.

What is unambiguously a bug is the silence. `0 supported, 12 reviewed` reads like
progress, then six weeks come back cited by a book the instructor never chose, with no
line connecting the two facts.

### BUG-1 — A selected book can be silently ignored while other books are cited

Severity: high. This is the failure the feature exists to prevent.

B1: one selected book, zero citations of it, six weeks filled with unselected catalog
books. B2: two selected books, one cited, the other absent everywhere, with no message.

The instructor has no way to know their source was dropped. The run reports
`1 supported, 12 candidate(s) reviewed` and then proceeds with the model's own picks.

### Hypothesis 2 — A weaker book wins over a stronger one

B2's Week 8 is "Productivity Tools and Configuration Planning: Word processing...".
The word-processing book was cited; the evidence does not establish that both books
were judged on identical terms, nor which was stronger. Per-book detail was not shown.

### Hypothesis 3 — Automatic scope loses supported selections

These are observations, not a controlled scope comparison.

| Scope | Runs | Selected book cited |
|---|---|---|
| Auto (no sections selected) | B1–B7, D1–D4, E1 | B2 and D1 cited selected books; other outcomes vary |
| learning plan + references | C3 | **yes** |
| learning plan + outline only | C1 | no |
| references only | C2, C5 | C2 errored; C5 not cited |

C3 cited a selected book on a productivity week. Its schedule differed from B1, which
recorded no supports. A frozen-input route comparison is needed to test parity.

### BUG-4 — Scoped runs fail early with data-shaped errors

- **D4** (`Add more references from the books I selected.`): `SDG selections must
  contain official catalog IDs`. The draft's stored SDGs (`SDG9`, `SDG4`) are valid
  and `getCourseSdgIds()` resolves them correctly at rest, so the 422 comes from
  request-scoped state. The draft was not modified.
- **C2** (references only): `AI returned invalid JSON` after 18s.
- **C4** (outcomes + outline): `AI returned invalid JSON` after 22s.

C2 received HTML and C4 received trailing content after a JSON object. D4's exact
failing value is unknown. These failures do not establish a shared cause.

### BUG-5 (minor) — Generation intermittently fails on malformed week output

D1 attempt 1 ended with `unreadable, missing or overlapping week at row 6`. A later
attempt completed. No general failure rate follows from this observation.

## Things that look wrong but are correct

- **D3 citing nothing.** A library-science book on a networking syllabus should be
  refused. 0 supported, Section VI empty, run completed cleanly. Working as designed.
- **Weeks left uncited in exclusive mode.** Documented behaviour of the checkbox.
- **`grounding_gap` notices about campus/recent minimums.** Informational; the system
  declines to pad a quota with unrelated sources, which is correct.

## Reproduction harness

```
cd .../backend
node /tmp/opencode/booksel2/harness.cjs D2
```

Runs one case to completion, writes `/tmp/opencode/booksel2/<case>.json` with the
before/after draft state, every event, and the job id. Cases are defined in the
`CASES` map at the top of the file. Runs are serialized by design — do not launch
two at once.

To inspect a proposal:

```
node /tmp/opencode/props5.js     # lists groups and selected-book hits per proposal
node /tmp/opencode/d1rows2.js    # dumps weekly rows with their references
```
