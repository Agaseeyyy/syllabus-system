# Manual Test Prompts — Instructor Source Selection

Every prompt that was actually run through the UI/generation pipeline during this
feature, recovered from the runner scripts and result files in `/tmp/opencode`.

**Important:** the test harnesses (`runner.cjs`, `runner-e.cjs`, `runner8.cjs`) are
just libraries. The per-case lists were throwaway scripts that no longer exist, but
every prompt is preserved below and also inside each saved result JSON.

---

## Setup before testing

```
URL:    http://localhost:3000/instructors/syllabi-list/<draftId>?mode=edit
Login:  qa-instructor@cspc.edu.ph / QAPassword123!
```

Steps for every case:

1. Open the draft editor.
2. Open the **SAM drawer** (right panel).
3. Go to the **Books** tab.
4. Clear any existing sources (× on each card).
5. Search the catalog for the case's book, click **Add source**.
6. Go back to the **Assist** tab.
7. Set the scope if the case specifies one (otherwise clear all badges = **Auto**).
8. Paste the prompt into the instruction box (or leave blank).
9. Click **Generate syllabus update**.

### Seed drafts (template `CCS official test mappings`, all empty plan + Section VI)

| Course | Draft ID |
|---|---|
| IT 101 Introduction to Computing | `cmwekwd9d0000bjse142kr30c` |
| IT 1211 Networking 2 | `cmwekwdah0001bjse3b8y7mh7` |
| ITA 315 Methods of Research | `cmwekwdb60002bjseo6r45wui` |

---

## Series A — end-to-end, Auto scope, IT 101

Draft: `cmwekwd9d0000bjse142kr30c` · Book to add: **Computer fundamentals**

| Case | Prompt | What it tests |
|---|---|---|
| **A1** | *(blank)* | Baseline. Selected book should be cited where the evidence supports it. |
| **A2** | `add more references from the books I selected` | Reference-only request. **Expected:** may end with `422 no reviewable changes` if the book is already listed — that is dedupe working, not a bug. |
| **A3** | `Please update the syllabus for Introduction to Computing with modern industry practices. Ensure all course references and weekly readings are published in 2018 or later. Integrate our chosen library reference books into the laboratory and practical exercise schedule.` | Year floor (2018) + priority book together. Selected book must not be dropped by the year filter, or must be reported as dropped **with the right reason**. |

**Past outcomes:** A1 done, book in Section VI ×2, 5 plan rows cited. A3 done, Section VI ×1, 3 rows cited.

---

## Series M — scoped generation (mixed sections), IT 101

Draft: `cmwekwd9d0000bjse142kr30c` · Book to add: **Computer fundamentals**

| Case | Prompt | Scope badges | What it tests |
|---|---|---|---|
| **M1** | *(blank)* | `learning_plan`, `course_outline` | Priority books must reach the pool when there is no references section in scope. |
| **M2** | *(blank)* | `learning_plan`, `suggested_additional_references` | Priority round + bibliography capacity together. |
| **M3** | *(blank)* | `course_outcomes`, `course_outline` | No plan and no references in scope — **expected:** no citations at all. |
| **M4** | `prioritize my selected books` | `learning_plan`, `course_outline`, `suggested_additional_references` | Prompt-routed priority. **Known issue:** this phrasing can route to the operations engine and produce nothing. |
| **M5** | `only use CSPC library books` | `learning_plan`, `course_outline`, `suggested_additional_references` | Source-tag narrowing combined with a priority book. |

**Past outcomes:** M1 done, M2 done (Sec VI ×1), M3 done, M4 **failed**, M5 done (Sec VI ×1).

---

## Runs that produced actual proposals (Nov 12, 22:54–23:10)

These are the **only** runs with real generated output. They were invoked through
the backend with `persistProposal` stubbed to write a file, not through browser
clicks.

| File in `/tmp/opencode/shots9/` | Created |
|---|---|
| `s1-proposal.json` + `s1-section-vi.png` | Nov 12 22:54 |
| `s10-proposal.json` + `s10-section-vi.png` | Nov 12 23:03 |
| `s11-proposal.json` + `s11-section-vi.png` | Nov 12 23:08 |
| `s7-proposal.json` + `s7-section-vi.png` | Nov 12 23:10 |

This is the **2/4** result in the handoff: four proposals completed, the selected
book appeared in Section VI in two. One was refused by the assessor (correct), one
was a references-only scope. The exact prompt behind `s11` was not recorded.

> The labels `s1`/`s7`/`s10` are reused from the Nov 13 matrix below. **They are
> different runs** — the Nov 12 files predate the matrix and are not its results.

---

## Series S — empty-draft matrix, all three courses (Nov 13, newest)

These were the last runs against the current code. Each is a blank prompt.

| Case | Draft | Book to search | Scope |
|---|---|---|---|
| **S1** | IT 101 `cmwekwd9d0000bjse142kr30c` | `Computer fundamentals` | Auto |
| **S7** | ITA 315 `cmwekwdb60002bjseo6r45wui` | `Research methods using R` | `VI. SUGGESTED ADDITIONAL REFERENCES` |
| **S10** | IT 1211 `cmwekwdah0001bjse3b8y7mh7` | `A text book of computer networks` | Auto |

**On the course description.** These three runs died with `Course description is
required for AI generation.` That is **not** a feature bug and is **out of scope**.
The instructor supplies the course description as part of setting up a syllabus —
it is test setup, like picking the template. The clone's program plan placements do
have descriptions (IT 101, IT 1211, ITA 315 all resolve one), so a run that reports
this is pointed at a syllabus whose course genuinely has none. Do not investigate
it, do not file it, and do not treat it as evidence about source selection.

---

## Series E — cross-course prompts (Nov 11)

Two courses, five prompt shapes each. Prompts are identical across courses, which
makes the pair useful for spotting course-specific behaviour.

Draft **ITEC 312**: `cmvqj1k25000n5usetsdva2hl` · Book: **book id `cmtsgcrrq004hcz8ku2nxlwsc`**
Draft **IT 1211**: `cmu1llvmt03qkf18kdihbaqia` · Book: **book id `cmu1llvmt03qkf18kdihbaqia`**

> Both of these drafts are old and use generic columns. They fail with
> *"Map the Week range and Learning content columns …"* — the legacy-template /
> column-mapping issue that is **out of scope** for this feature. Use the IT 101 /
> IT 1211 / ITA 315 seed drafts above instead.

| Case | Prompt |
|---|---|
| **E1** | *(blank)* |
| **E2** | `prioritize my selected books` |
| **E3** | `add more references from the books I selected` |
| **E4** | `Design a comprehensive introductory programming syllabus covering fundamental concepts through object-oriented design and data structures. Include weekly practical exercises and ensure reference materials from my selected books are actively cited throughout the instructional schedule.` |
| **E5** | *(blank, no book added)* — control run proving nothing changes when no source is selected |

IT 1211's E4 phrasing:

```
Develop an advanced networking syllabus focused on switches, routers, and network infrastructure. Organize practical hands-on packet tracer activities for each module, ensure comprehensive coverage of routing protocols and network security, and incorporate references from my selected textbook across the schedule.
```

**Past outcomes:** E4 (both courses) completed and cited the book in plan sources;
everything else failed on the template column mapping.

---

## Year-window prompts (matrix test, backend-level)

Run directly against `resolveCitationRequest`, not the UI. Useful to know the
expected floor resolution when you test year prompts manually:

| Prompt | Expected floor |
|---|---|
| *(blank)* | none |
| `last 8 years` | 2018 |
| `since 2018` | 2018 |

Full matrix in `/tmp/opencode/citation-request-matrix.json`.

---

## The test you actually still need: exclusive mode

**This has never been browser-tested.** It is the one open verification item for
this feature.

> Be aware: no browser-driven run has produced a proposal since Nov 12. The Nov 13
> browser sessions all stopped before generation (`shots6` saved screenshots only,
> `shots8` died in 8–10s). So this test is genuinely unverified, not "probably fine
> because the unit test passes".

1. Open IT 101 `cmwekwd9d0000bjse142kr30c` (or any seed draft).
2. Books tab → **Add source** for **three** books, ideally from different topic
   areas so at least one week will not be supported by any of them.
3. Tick **“Cite only my selected sources”**.
4. Assist tab → blank prompt → Generate.
5. Open the proposal's Section VI and the weekly plan.

**Pass conditions:**

- Every cited book is one of your three. No fourth book appears anywhere.
- At least one week is left **uncited** if none of your three books supports it —
  that is the checkbox doing what it says, not a failure.
- A selected book whose evidence doesn't fit a week is still **refused**. The
  strict assessor is not bypassed by selection.

**To compare:** repeat the same run with the checkbox **off**. Other catalog books
may appear. That difference is the whole feature.

**If it fails:** grab the backend log (`/tmp/opencode/wt-be-exclusive.log`) and
check whether the pool filter at `topic-citation-planner.js` `stageContextFor`
received `exclusiveBooks: true` — the flag travels from the checkbox through
`exclusiveBooks` in the generate payload.

---

## Reading the results

Each run's result JSON records:

| Field | Meaning |
|---|---|
| `terminalStatus` | `done` / `failed` |
| `engineChosen` | which engine handled it (operations vs generation) |
| `priorityEvent` | the "prioritizing your selected sources" event — **null means it never fired** |
| `secVIBookOccurrences` | how many times the target book appears in Section VI |
| `targetBookInPlanSources` | target book attached to a weekly row |
| `lpRowsCitingBook` | the actual weekly reference text citing it |

`priorityEvent: null` with a completed run is the signature of the old
`annotationTransportMissing` bug — already fixed, but worth watching for a regression.
