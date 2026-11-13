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
| **D1** | 3 networking books, exclusive ON, Auto, blank prompt | **PARTIAL** (see below) |
| A1, A3–A8, B1–B7, C1–C5, D2–D4, E1–E3 | | **NOT RUN** |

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

## Why this is incomplete

The first agent (launched by mistake on the wrong model) was stopped after recon and
ran zero cases. Its replacement ran D1/D2/D3 concurrently, each generation ran 3-5
minutes, and its HTTP poller dropped (`TypeError: fetch failed`) before any completed.
Those three runs did in fact persist proposals (visible as `prop_3954f6b7…`,
`prop_625f3d28…`, `prop_457801d2…` at 09:11-09:12) but were never recorded or analysed
by the agent.

This session replaced that with a serialized, detached harness
(`/tmp/opencode/booksel2/harness.cjs`) that polls in-process and records DB truth.
Only A2 and D1 were completed before reaching a sensible stopping point.

## Not yet tested — ranked by value

1. **D2** — same three books, exclusive **OFF**. Directly proves the contrast.
2. **D3** — one book that does not fit the course, exclusive ON. Proves the assessor
   is not bypassed by selection.
3. **B2** — Spreadsheets + word processing on IT 101, Auto, blank. The original
   productivity-week bug.
4. **C1–C3** — scoped generation (plan only / references only / both).
5. **D4**, **B1**, **B3–B7**, **A1**, **A3–A8**, **E1–E3**.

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
