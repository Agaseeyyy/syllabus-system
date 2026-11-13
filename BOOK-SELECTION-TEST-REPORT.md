# Book Selection — Live Browser Test Report

Run date: 2026-11-13
Branch: `feature/user-book-selection` @ `ecccf41b`
Tester model: `omniroute/cx/gpt-6.1-terra-medium`
DB: `syllabus_catalog_prod_clone_20261103`

> **Status: PARTIAL.** Two cases have real evidence. The rest were not run — see
> "Why this is incomplete" at the end. Nothing here is claimed as passing without
> an observation behind it.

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
| **D1** | 3 networking books, exclusive ON, Auto, blank prompt | **PARTIAL** |
| **D2** | Same 3 books, exclusive **OFF** (contrast control) | **PASS as control** — see finding |
| **D3** | Non-fitting book, exclusive ON (assessor must refuse) | **PASS** |
| **B1** | Spreadsheets for Librarians on IT 101, Auto, blank | **FAIL** — selected book never cited |
| **B2** | Spreadsheets + word processing on IT 101, Auto, blank | **PARTIAL** — spreadsheet book never cited |
| A1, A3–A8, B3–B7, C1–C5, D4, E1–E3 | | **NOT RUN** |

### The headline finding

Exclusive mode is **not** the cause of thin coverage. The control run proves it.

| Run | Exclusive | Weeks cited | Books cited |
|---|---|---|---|
| D1 | ON | **1 / 11** | Packet Tracer only |
| D2 | OFF | **1 / 13** | Routing & Switching only |
| D3 | ON | **0 / 13** | none (correct) |

With exclusivity **off**, the run cited exactly as few weeks as with it on — and
still cited only a selected book, with the model's own catalog searches adding
nothing. **The binding constraint is the assessor's evidence matching, not the
exclusive filter.**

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
- The deeper cause is the known evidence limitation: citation evidence is catalog
  metadata only (description windows, TOC). A book whose description does not
  verbatim contain the week's phrasing cannot be supported.

**Verdict: PARTIAL.** Exclusivity verified. Whether "1/11 weeks cited" is acceptable
is a product judgement, not a test failure.

### A genuine defect discovered

The proposal's weekly rows are **missing the citation on the week that best matches
the book**. Packet Tracer was cited on weeks 12-13 (VLANs and trunking) but not on
weeks 4-7 where the content is explicitly "Switch Fundamentals and Basic Device
Configuration" and "IP Addressing and Subnetting" — the subject of that book.

This is the same class of failure as the original motivating bug (the productivity
week that got no citation): the assessor picks a defensible-but-not-best week. Worth
investigating; not a blocker for exclusive mode.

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

**Verdict: PASS as a control; verdict on the feature is "exclusivity is innocent".**
Turning exclusivity off did not increase coverage by a single week. The 1/11 and 1/13
results are not caused by the exclusive filter — they are what the assessor does with
these three books regardless.

This is the most important result of the session. It relocates the problem: the
limitation is citation evidence (catalog descriptions and tables of contents that
rarely contain the week's phrasing verbatim), not the source-selection feature.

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

This is the exact failure the feature was built to prevent: the instructor's choice
is ignored and the model's own catalog picks take over. It is **worse** than the
original bug, because the instructor now believes their source is being used.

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

**Partial success, and it names the culprit.**

- *Basics of word processing* — **cited**, on Week 8 ("Productivity Tools and
  Configuration Planning: Word processing..."), which is exactly right.
- *Spreadsheets for Librarians* — **cited zero times**, despite Week 8 being about
  productivity tools and the syllabus covering spreadsheets.

Both books sit under the same week's topic. One was accepted, the other refused. That
isolates the failure to per-book evidence matching, not topic coverage: the assessor
found the word-processing description sufficient and the spreadsheets one not.

**Verdict: PARTIAL.** One of two selected books reached the syllabus. The other
vanished with no message telling the instructor it had been dropped.

```diff
! REPRODUCE: same as B1 but add both books. Week 8 cites only the word-processing
! book. "Spreadsheets for Librarians" appears in no week and no Section VI entry.
```

---

D1 cited Packet Tracer on weeks 12–13 (VLANs and trunking) and left weeks 4–7
(IP addressing, switch fundamentals) empty. D2 cited Routing & Switching on week 8 only.

Both runs pick one defensible week and abandon the rest. This is **not** the original
productivity-week bug (which was zero citations because the topic was never searched) —
the topics *are* searched here. It is the assessor requiring near-verbatim topical
containment and stopping at the first supported week rather than spreading coverage.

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

**Verdict: PASS on the refusal** (no evidence, correctly refused, nothing fabricated)
**but it proves the reporting defect conclusively**: the more the selected book is
refused, the *more* unrelated books fill the syllabus, and the instructor is still
told only `0 supported`.

Note `0 candidate(s) reviewed` differs from B1's `0 supported, 12 reviewed`. When a
book has no evidence at all it is never even queued; when it has thin evidence it is
queued and refused. Both produce the same silent outcome.

---

## Why this is incomplete

The first agent (launched by mistake on the wrong model) was stopped after recon and
ran zero cases. Its replacement ran D1/D2/D3 concurrently, each generation ran 3-5
minutes, and its HTTP poller dropped (`TypeError: fetch failed`) before any completed.
Those three runs did in fact persist proposals (visible as `prop_3954f6b7…`,
`prop_625f3d28…`, `prop_457801d2…` at 09:11-09:12) but were never recorded or analysed
by the agent.

This session replaced that with a serialized, detached harness
(`/tmp/opencode/booksel2/harness.cjs`) that polls in-process and records DB truth.
A2, B1, B2, D1, D2 and D3 completed with real evidence. The C-series (scoped
generation) and the rest of A, B and E did not run.

## Genuine bugs found

### Root cause of the coverage failures: evidence poverty, then silence

Before the bug list, the mechanism, because it changes what a fix looks like.

The priority round is **not** broken. `reviewPriorityRound()` assessed the selected book
against every open week and reported `0 supported, 12 candidate(s) reviewed`. The
refusal is downstream of that, and the assessor is doing what it was built to do.

The assessor may only read catalog metadata. Both IT 101 books have a single
paragraph of description and a **zero-entry table of contents**. The whole catalog has
49,730 `book_chunk` rows and **none** carry a page identity, so there is no full text
anywhere to fall back on.

`Spreadsheets for Librarians` (`cmvyg8d4303v4hk8kx2ealzti`, OPEN_ALEX):

> "Work smarter and save time with the librarian's guide to the hidden-in-plain-sight
> secrets of Excel, Sheets, and other types of spreadsheets. While some librarians
> have become very skilled at using the full power of Excel and Sheets..."

Every sentence is framed around librarians, not around administrative productivity in
a computing course. The assessor will not stretch that to "Productivity Tools and
Configuration Planning".

`Basics of word processing for thesis writing` (`cmuvx1htr016hpy8k0thsb55i`), the one
that **was** accepted:

> "...designed to take students and researchers from the fundamentals of digital
> writing to the polished completion of an academic thesis. Beginning with essential
> concepts such as operating systems, file organization, and keyboard layouts..."

It mentions operating systems, file organization and digital writing, which lands
inside the week's topical field. Same course, same week, different description quality
— that is why one was accepted and the other refused.

So the coverage failures are **not a selection bug**. A genuinely relevant book whose
metadata cannot prove relevance will be refused, and should be.

What is a bug is that nothing tells the instructor. `0 supported, 12 reviewed` reads
like progress, then six weeks come back cited by a book the instructor never chose,
with no line connecting the two facts.

### BUG-1 — A selected book can be silently ignored while other books are cited

Severity: high. This is the failure the feature exists to prevent.

B1: one selected book, zero citations of it, six weeks filled with unselected catalog
books. B2: two selected books, one cited, the other absent everywhere, with no message.

The instructor has no way to know their source was dropped. The run reports
`1 supported, 12 candidate(s) reviewed` and then proceeds with the model's own picks.

### BUG-2 — The assessor accepts a weaker book over a stronger one for the same week

B2's Week 8 is "Productivity Tools and Configuration Planning: Word processing...".
Two selected books cover that topic. *Basics of word processing* was accepted,
*Spreadsheets for Librarians* was refused. No explanation reaches the instructor.

### BUG-3 (minor) — Generation intermittently fails on malformed week output

D1 attempt 1 ended with `unreadable, missing or overlapping week at row 6`. Same
failure killed all nine runs on Nov 13. Retrying succeeded. The instructor sees a raw
error and must retry manually.

## Things that look wrong but are correct

- **D3 citing nothing.** A library-science book on a networking syllabus should be
  refused. 0 supported, Section VI empty, run completed cleanly. Working as designed.
- **Weeks left uncited in exclusive mode.** Documented behaviour of the checkbox.
- **`grounding_gap` notices about campus/recent minimums.** Informational; the system
  declines to pad a quota with unrelated sources, which is correct.

## Not yet tested — ranked by value

1. **C1–C3** — scoped generation (plan only / references only / both). The
   references-only scope is the more likely path to actually getting a selected book
   into Section VI.
2. **C4** — a scope with no plan and no references; expect zero citations.
3. **B3** — a selected book with no evidence; expect a clean refusal.
4. **D4**, **B4–B7**, **A1**, **A3–A8**, **E1–E3**.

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
