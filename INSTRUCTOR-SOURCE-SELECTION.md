# Instructor Source Selection — Full Session Handoff

**Branch:** `feature/user-book-selection`
**Worktree:** `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`
**HEAD:** `85d0c3fc`
**Base:** main @ `8aa427c6` (main has since moved 1 commit ahead → `38547e26`)
**Status:** 22 commits, **not merged**, working tree clean after this doc. Rebase onto main still pending.

**Companion doc:** `MANUAL-TEST-PROMPTS.md` — every prompt actually run, by series, plus the one test still outstanding.

---

## 1. Why this feature exists

The AI syllabus generator drafts a learning plan, then runs its **own** catalog searches (`lookupBook`) to cite a textbook per week. It sometimes fails to search whole topic areas. Real observed case: the week *"Application Processing and Productivity Tools: Word processing, spreadsheets"* got **zero citations** because the model only searched theoretical computing topics and never queried office productivity.

Catalog reality:
- 49,730 `book_chunk` rows, **0 have pageIdentity** → no full text
- Citation evidence is 100% catalog metadata (`book.description` windows + `rawData.tableOfContents`)
- A strict LLM assessor (`evaluate-topic-evidence.js`) refuses any candidate whose quote is not verbatim-contained and whose instructional meaning does not match the week

**So the fix:** let the instructor pick books from the catalog themselves, and feed those picks into the pipeline so the right books are in the pool.

---

## 2. Final design (what we settled on)

**A "source" is a generation input, not a manual citation.** NotebookLM model:
- Instructor searches the catalog in a **Books** tab, ticks books, clicks **Add source**
- Adding a source **does NOT** write anything into the draft. It records the book for the next generation.
- The **backend** adds the book to Section VI (references) and weekly learning-plan cells **during generation**, subject to the assessor.
- Nothing appears until you generate.

**Priority, not exclusivity — unless opted in:**
- Default: selected books are assessed **first** for each week; other catalog books remain eligible
- Opt-in checkbox **"Cite only my selected sources"**: narrows every candidate pool to the selected ids. A week with no supporting source stays uncited.

---

## 3. User decisions (authoritative — do not re-litigate)

| Decision | Rationale given |
|---|---|
| Citations use the **pipeline's canonical format** (`Authors. Year. Title. Publisher. URL.`), NOT APA | The verifier resolves Section VI lines by that exact rendering; an APA line reads as ungrounded |
| Remove the manual "add to references" / "use for generation" buttons; one **Add source** action | Two verbs in one place, same weight, different policies = confusing |
| **Add source must not write to Section VI** | It is a generation input; manual reference editing should be an explicit instruction |
| Remove Program Outcomes from that tab; rename **Reference → Books** | POs already in the Assist Scope selector |
| Sources persist in **sessionStorage**, not the draft DB | A stale source list silently shaping later runs is worse than losing it |
| Assesor stays strict; priority never bypasses it | Guard must hold; a target the evidence doesn't support is refused |
| **Exclusive mode = explicit checkbox**, not prompt parsing | Deterministic; no LLM guessing |
| Legacy/stale syllabi + template-mapping failures are **separate issues** | "Old syllabi should not be tested at all" |
| No explainer paragraph in the sources summary; tooltip instead | "Most apps don't have those" |

---

## 4. Commit-by-commit

### Foundation
| Commit | What |
|---|---|
| `cbec72e4` | `book-lookup` search returns selectable records: `id, subtitle, sourceTags, sourceUrls, description, tableOfContents, citation` (+ `libraryLocation`, `callNumber`). Fixed `hybridSearch` merging on `isbn13\|\|title` (collapsed distinct biblio records) → merges on `id`. New `book-lookup/utils/citation-format.js` duplicates the AI citation renderer (book-lookup is a lower module than ai; importing back would cycle). Test pins both renderings equal. |
| `c8ff0089` | UI: panel enabled, multi-select, targets in sessionStorage, Action A append (later removed). |
| `e32acee6` | Backend: `selectedBookIds` resolved to server rows, seeded into `catalogEvidence`, `INSTRUCTOR-SELECTED TARGET BOOKS` prompt block, `reviewPriorityRound()` in the planner. |
| `93ad9bea` | Untracked gitignored Prisma symlink (accidentally committed). |

### Fix rounds (each found by testing/agents)
| Commit | What | How found |
|---|---|---|
| `e95c2fa1` | 4 fixes: yearFloor partition, `not_solicited` sweep, single-call seeding, priority round batching | Agent review #1 |
| `d470027d` | Refused target no longer disables the fallback sweep; priority round not gated on `catalogAssisted`; event only fires where honored | Agent review #2 |
| `559df195` | Bounded year window (`from 3000` no longer crashes); one floor source; report dropped targets | Agent matrix |
| `7d4c04a2` | Model's extracted year validated too; drop message names the right reason; retained pool uses the policy floor | **My live run** |
| `151774a6` | **Priority round no longer gated on `annotationTransportMissing`** — this was THE bug: full generation announced prioritization then assessed nothing | Agent browser test |
| `dd80cd9b` | Section-scope: seeding keys on references in scope (not plan); single-call prompt finally carries the source block | Agent section test |
| `54e0b46f` | Drop merely-suitable readings for sources that earned coverage (fixed a 502) | Agent auto/multi test |

### UI rework
| Commit | What |
|---|---|
| `7356b74d` | One **Add source** action; Reference tab → **Books**; PO block removed; cards link to real source (`View in library catalog` / `Read full text` / `View publication`) with shelf location + call number |
| `cea59b8d` | Icon-only catalog filter; publisher instead of source badges; `View ↗` compact |
| `42a143f2` | Add source moved to list header; removed nested `max-h-80` ScrollArea |
| `bf50df4b` | Sticky search + always-visible disabled Add source with tooltip |
| `7a4c817d` | Disabled Add source uses outline variant (was washed-out milky blue) |
| `13ff6644` | Sticky bar uses `bg-sidebar` not `bg-card` (was a stark white block) |
| `1a0872be` | Copy explaining what Add source does (later trimmed) |
| `3b3628d9` | **Removed the leftover manual Section VI write** — `addSources` only records the source now. Deleted `book-reference-append.ts` + 15 tests, `formatBookReference`, `resolveReferenceFieldKey`. Hook no longer takes `form`/`sections`. **Net −686 lines.** |
| `015d81b6` | Opt-in **exclusive sources** |
| `781769a3` | Load-bearing test for exclusive mode |
| `85d0c3fc` | Removed explainer paragraph → inline checkbox + info tooltip; outline buttons for Back to Assist / Clear / per-source Remove |

---

## 5. Architecture map

```
Frontend
  use-suggested-books.ts          sources state (sessionStorage), exclusive flag, search+filter
  suggested-books-panel.tsx       Books tab: search, filter, cards, summary, exclusive checkbox
  use-draft-syllabus-ai.ts        sends selectedBookIds + exclusiveBooks with generate
  generate-ai-suggestion.action.ts payload type

Backend
  ai.controller.js                request passthrough (validates sourceTags for search)
  ai.service.js                   normalize/cap selectedBookIds (MAX_SELECTED_BOOKS=20),
                                  resolve priorityBooks, seedPriorityBooksIntoEvidence()
                                  for the single-call path, exclusiveBooks threading
  suggestion-cache.js             selectedBookIds + exclusiveBooks in the cache key
  generate-chunked.js             seeds priority books into catalogEvidence under
                                  citationCourseSubject() identity; prompt block;
                                  policy/yearFloor filtering with reporting
  reference-postprocess.js        threads priorityBookIds + exclusiveBooks to the planner
  topic-citation-planner.js       reviewPriorityRound() BEFORE proposals; isPriorityBook
                                  ranking; exclusive pool filter; suitableReadings filter
  catalog-evidence-store.js       partitions evidence by course identity + policy + yearFloor
```

**Critical seam:** `catalogEvidence.retain()` and `.read()` must use the **same** `courseContextFingerprint` (title/code/description) and the **same** `yearFloor`. A mismatch makes seeded books invisible — this exact bug recurred three times.

---

## 6. Invariants (verified, must stay)

- `contractVersion: 5` week-scope citations, `weekScope: true`
- `MAX_SOURCES_PER_WEEK = 3`
- Week-scope bibliography capacity 30 total / 10 supplementary (`citation-selection.js`)
- `subjectiveCoverage` → `substantiveCoverage` normalization (`evaluate-topic-evidence.js`)
- Bare `CARE WEEK` rows with `N/A` cells and bare week numbers
- **Untouched files (zero diff vs main):** `evaluate-topic-evidence.js`, `citation-selection.js`, `llm/prompts.js`

---

## 7. Test state (as of `85d0c3fc`)

| Suite | Result |
|---|---|
| Backend `node --test tests/ai-*.test.js` | **698 pass / 6 fail** |
| Frontend `npx vitest run` | **206 pass / 2 fail** |
| `tsc --noEmit` | 0 errors |
| eslint on touched files | matches main |

**The 6 backend failures are pre-existing on main** (same names):
1. full outline and assessment drafting consume the same completed scheduled blocks
2. full generation starts references after plan without waiting for assessment; exhausted errors are not repeated
3. the chunked generator retries an N/A shell row and names the week rule
4. replay: a coordinated full generation runs the assisted path end to end
5. Real Learning Plan fields append three distinct rows and reject unchanged regeneration without persistence
6. RF01/RF02: reference generation grounds three additions and preserves adjacent lists; missing catalog evidence rejects

Most surface as: *"Map the week range, learning content and references columns…"* — fixture templates not satisfying the coordinated-generation column-role precondition.

**The 2 frontend failures are pre-existing:** `generation-job-clarification`, `topic-sdgs`.

**New test files added:**
- `backend/tests/ai-book-selection-catalog-format.test.js` (5)
- `backend/tests/ai-book-selection-priority.test.js` (14)
- `backend/tests/ai-book-selection-year-guards.test.js` (11)
- `backend/tests/ai-book-selection-section-scope.test.js` (6)
- `frontend/test/use-suggested-books.test.tsx` (13)

---

## 8. Live-verified results

**Nov 12 run (`cx/gpt-6.1-terra-medium`, 4 completed proposals, backend-invoked with
`persistProposal` stubbed — not browser clicks). Files in `/tmp/opencode/shots9/`:**

| Run | Book in proposal Section VI |
|---|---|
| IT 101 Auto | ✅ |
| IT 1211 Networking 2 Auto | ❌ — assessor refused (description was only a subject heading) |
| ITA 315 Methods of Research Auto | ✅ |
| IT 101 references-only scope | ❌ — no plan in scope, bibliography built independently |

**2/4 is correct behavior**, not a bug. Sources are candidates; the assessor decides. The earlier test brief wrongly asserted the book must always appear — that brief was wrong, not the code.

**Earlier full-generation run:** Row 3 (Word processing / spreadsheets) cited *Illustrated series, Microsoft 365 office 2021 advanced* + *Microsoft Excel 365 bible* after the annotation-transport fix.

**No browser-driven run has produced a proposal since Nov 12.** The Nov 13 browser
sessions stopped before generation: `shots6` (12:57–13:03) saved screenshots only
with no result record, and `shots8` (14:13–14:17) ran the S1/S7/S10 matrix three
times each and died in 8–10s. Treat the Nov 12 numbers as the last real evidence.

**Exclusive mode is unit-tested but NOT browser-tested.**

---

## 9. Open items

| Item | Status |
|---|---|
| **Rebase onto main** (`38547e26`) | **Pending** — main is 1 commit ahead |
| Exclusive mode browser test | Not done |
| S1-with-prompt runs often yield 0 citations (prompt wording shifts topics past verbatim containment) | Known, correct-but-fragile |
| OpenAlex books with no description/TOC can never be prioritized | Design limitation (no evidence to assess) |
| Prompt `"prioritize my selected books"` may route to operations engine | Request-classifier behavior, pre-existing |
| "add more references" when book already listed → `422 no reviewable changes` | Dedupe working as designed |
| Model typo `substangementCoverage` discards a decision | Pre-existing JSON-lapse defect |
| Exclusive mode: consider warning modal with "don't show again" | User mentioned; currently tooltip only |

### Explicitly out of scope — do not chase these

| Thing | Why it is not ours |
|---|---|
| **`Course description is required for AI generation.`** | The instructor supplies the course description as setup. A course without one is a fixture choice, not a feature bug. |
| **Legacy / stale syllabi** | Old syllabi should not be tested at all. |
| **`Map the Week range and Learning content columns …`** | Template-mapping / column-role issue on drafts using generic columns. Separate problem. |
| **`422 no reviewable changes`** | Dedupe working as designed when the source is already listed. |

---

## 10. Environment / how to run

```bash
# worktree
cd ~/Documents/projects/personal/syllabus-system-book-selection

# services (both must run from this worktree)
cd backend && node server.js          # :5000 — ALWAYS run backend cmds from backend/ cwd (dotenv uses process.cwd())
cd frontend && npx next dev           # :3000

# tests
cd backend && node --test tests/ai-*.test.js
cd frontend && npx vitest run && npx tsc --noEmit
```

**DB:** `syllabus_catalog_prod_clone_20261103` ONLY. **NEVER `cspc_sam`.** Guard every script with `SELECT current_database()`.

**Login for browser testing:** `qa-instructor@cspc.edu.ph` / `QAPassword123!`

**Worktree setup traps (all gitignored, must be symlinked/copied):**
1. Root `node_modules` → symlink (pnpm workspace; deps hoisted to root)
2. `backend/node_modules`, `frontend/node_modules` → real dirs or symlinks (Next/Turbopack **rejects** symlinked `node_modules` — use `cp -al`)
3. `backend/src/shared/lib/db/generated` → symlink (Prisma client)
4. `backend/tests/fixtures/` → **copy** from main checkout (gitignored)
5. `backend/.env`, `frontend/.env.local` → symlinks. **`.env.local` needs a real file** with `NEXT_PUBLIC_API_URL="http://localhost:5000"` + `BETTER_AUTH_SECRET` (else `Failed to parse URL from /api/auth/get-session`)
6. `pnpm --filter @syllabus-system/shared build` if tsc/vitest fail on shared resolution

**Gotcha:** `git add -A` repeatedly sweeps the gitignored Prisma symlink into commits. Use explicit paths.

---

## 11. Live-test invocation pattern

```js
// from backend/ cwd
await require(".../admin/ai-config.service.js").syncEnvFromDb();   // FIRST
const proposalService = require(".../generation/proposal-service.js");
proposalService.persistProposal = async (p) => { fs.writeFileSync("/tmp/...json", JSON.stringify(p,null,2));
  return { ...p, proposalId: "prop_readonly", status: "PROPOSED" }; };
await require(".../ai/ai.service.js").generateSyllabusSuggestion({
  syllabusId, mode: "full", withBookLookup: true,
  selectedBookIds: [id], exclusiveBooks: false, instruction: "",
  actorId: "usr_qa_admin",               // omitting this fails persist with P2003
  onEvent: (type, message) => {},
});
```
**`onEvent` signature is positional `(type, message)` — NOT an object.** This mistake silently swallowed events once.

---

## 12. Seed fixtures currently in the clone

Three DRAFT syllabi, template `CCS official test mappings` (has valid `week_range`/`learning_content` outline roles), 1 PO each, empty learning_plan and Section VI, course descriptions resolved from `program planCourse`:

| Course | Draft ID |
|---|---|
| IT 101 Introduction to Computing | `cmwekwd9d0000bjse142kr30c` |
| IT 1211 Networking 2 | `cmwekwdah0001bjse3b8y7mh7` |
| ITA 315 Methods of Research | `cmwekwdb60002bjseo6r45wui` |

**Important:** `course_description` is a managed field that resolves from `program_course.courseDescription` (`src/modules/templates/structure/course-metadata.js:55`, `course_description: ({ program plan }) => program plan?.courseDescription`). Instructors supply it in the **program plan placement** UI, not the syllabus editor.

**It is out of scope for this feature.** A course description is test setup the
instructor provides, like choosing the template. A run that fails with
`Course description is required for AI generation.` is pointed at a course that has
none — do not investigate it, and do not read it as evidence about source
selection.

---

## 13. Lessons learned (things that burned us)

1. **A comment saying what the code should do does not make the code do it.** `reviewPriorityRound`'s comment said the transport gate must not apply; the code applied it. It took a browser run to see it.
2. **Verify the integration, not the unit.** Four separate bugs were found by external testing after my own tests passed.
3. **A test that doesn't fail without the fix is not a test.** Several of my tests passed with the fix removed. Check by reverting.
4. **Fixtures must mirror production.** My priority tests omitted `citationScope: "week"` for many rounds, so the fallback path was never exercised.
5. **Silent no-ops are the worst failure mode.** Dropped targets, invisible seeded books, swallowed events — all reported as "working".
6. **Side effects change routing.** The client-side Section VI write made the draft "populated", which sent prompts to the operations engine.

---

## 14. Next steps

1. `git rebase main` in the worktree, re-run both suites.
2. Browser-test exclusive mode (select 3 books, tick "Cite only my selected sources", generate, confirm no other books cited).
3. Merge.
