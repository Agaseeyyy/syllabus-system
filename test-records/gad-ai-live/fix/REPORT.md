# GAD / Responsible-AI P0 + LP→outline reprojection — fix, test, live verify, deploy

Scope: P0‑1/P0‑2 (instruction-authorized themes), P0‑3 (planner treats a theme as content),
P0‑4 (SDG-only contract scoped to explicit SDG requests), P1 (LP→outline reprojection on edit
paths). Not in scope: catalog seeding/citations (PCW/CHED), `<ol>` normalization on REFINE,
broad observability. Source HEAD at start `9a4c15bf`; worktree `fix/week1-orientation`.

## 1. Code commits (both revertible)

| Commit | Content |
|---|---|
| `e1500335608a9e0ac382c47ade10f1c56a62f736` | requested-concept fact, prompt two-arm rule, scrubber allowlist, planner theme/SDG rules, honest INVALID_PLAN, LP→outline reprojection, focused tests |
| `bee11d784d280c61d90fbfd63e52e34f7cb02eb4` | variance hardening: `isTopicSdgTarget` requires an explicit SDG **request** as well as an SDG operation instruction; SDG-on-prose plans fed back; regression test |

No shared/ files changed → no `shared/dist` rebuild needed. No `ai_config`, no migration, no
existing-draft migration. No source draft or user draft was proposed against or applied to.

## 2. Diff per fix / root-cause resolution

**P0‑1 — theme dropped by the generation prompt.** `generation/requested-concepts.js` (new, pure)
extracts instructor-named phrases structurally (acronym+expansion, quoted, "responsible X",
"X ethics/perspectives/lens", hyphenated adjectives); no theme lexicon, capped at 8, original
wording preserved. `generation/request-facts.js` adds `requestedConcepts` + `sdgRequest` facts;
`generation/request-strategy.js` already carries `facts`. `ai.service.js` carries the fact into
`buildSyllabusPrompt`, the chunked `basePromptArgs`, the `plan scope` log, and the bounded-update
chain. `llm/prompts.js` (`getSyllabusPrompt`, `getRevisionPrompt`) splits the old DROP rule into an
off-subject arm (unchanged) and an AUTHORIZED CROSS-CUTTING THEMES arm gated on
`requestedConcepts.length > 0`: the named theme must appear in **both** `learning_content` and
`learning_outcome` cells of the affected week, with activities/assessment optional. NO INSTRUCTION
IMAGERY now exempts only the named theme. Root cause resolved: the command that told the model to
drop GAD/RAI no longer applies to an explicitly requested theme.

**P0‑2 — scrubber deleted surviving GAD lines.** `references/catalog-search-tool.js`
`isFreeOfInstructionBleed(..., authorizedConcepts = [])` keeps a line carrying an authorized
concept phrase; default callers are byte-identical. `guard/instruction-scrub.js` forwards the list;
callers in `ai.service.js:1669` and `generate-chunked.js:904,1058` pass
`requestStrategy?.facts?.requestedConcepts`. Off-subject QA bleed is still stripped.

**P0‑3 — shallow/duplicated theme edits.** `generation/operation-planner.js` adds a role-driven
planner + reviewer rule (topic/content **and** topic-outcome edits; edit an existing assessment
task with a unique `findText` instead of appending a duplicate "…with GAD lens" line) and a
deterministic post-plan shape check fed back once through the existing repair path. Non-week-scoped
theme requests are bounded by preservation rules; no whole-section rewrite.

**P0‑4 — every content-area edit treated as SDG-only.** `operation-run.js` now sets
`isTopicSdgTarget` only when the request **and** the operation instruction explicitly ask for SDG
metadata; stray `sdgIds` on prose edits are stripped before the vacuity guard; the no-op terminal
message is honest. `operation-planner.js` narrows the SDG-only planner/reviewer contract to explicit
SDG vocabulary ("topic SDGs", sdgIds, tag/set/clear, SDG focus) and feeds SDG-on-prose plans back.
`invalidPlanPrompt` no longer claims a "combined request" was rejected; it names the frozen section
and a concrete next step. Real SDG-only requests are unchanged (existing suite passes).

**P1 — LP-only edits left outline stale.** `generation/outline-reprojection.js` (new, pure) derives
a row-indexed outline patch from the before/after LP contents: only weeks whose teaching
content/topic-outcome changed, only the matching outline week row, unrelated rows untouched; no
eligible outline / excluded section / locked outline / no teaching change → `null`. `ai.service.js`
turns the patch into a labeled `REFINE` group in the **same proposal**, with `cells` authorization,
`scheduleBundle` + `contextReadKeys` so apply is atomic (LP and outline cannot be accepted
separately). Linked-update follow-ups keep the outline authoritative (`allowOutlineReprojection:
false`), and duplicate outline offers are suppressed.

## 3. Gates / tests

- New focused suite `backend/tests/ai-crosscutting-fixes.test.js`: **13/13** (concept extraction incl.
  a brand-new theme, fact payload, GAD line retained vs unrelated bleed dropped, prompt two arms,
  honest INVALID_PLAN, planner theme/SDG rules, prose edit not SDG target + sdgIds stripped,
  SDG-flavored variance cannot reach ALREADY_SATISFIED, reprojection narrow/no-op cases).
- SDG pipeline suite `ai-sdg-pipeline-fix.test.js`: **11/11** (real SDG-only path, genuine
  ALREADY_SATISFIED, executor/footer unchanged).
- Combined focused run (request-facts, SDG pipeline, M5 invalid-plan, scheduled-blocks,
  document-operations, update-generation-pipeline): **127/130**; the 3 residual failures reproduce
  unchanged on clean `9a4c15bf` (selected-book durable-store test, two citation-policy stub-shape
  tests) — none touched by this change.
- Extra regression batch (week1-orientation prompt, outcome-role prompt, learning-outcome-list,
  SDG retry/pin, linked-sections, relevance, coordinated generation, fresh intent): **94/95**; the
  one failure (coordinated-generation mapping) reproduces on clean HEAD.
- `npx eslint` on all changed backend source files + new tests: **exit 0**. No full suite (no shared
  contract changed).

## 4. Live verification — fresh IT 101 clones only, 10 planned runs

Clones `GADFIX-L{1..10}` from clean source; L3/L4/L6/L10 seeded from a real accepted baseline
(`F2-BASE-after-contents.json`) with zero extra model calls. `withBookLookup:false`, no applies to
any user draft. All artifacts in this directory (`*-RUN-payload|submit|poll|apply-*-|after-
contents|analysis.json`).

| Run | Job / proposal | Terminal | Ops / groups | Concept result (verbatim samples below) | Outline sync | Apply |
|---|---|---|---|---|---|---|
| L1 full/auto + GAD | `cd4d7cb4bbd389c000aa746e` / `prop_9821100725fc1e157facbd77` | done | 9 REGENERATE groups, LP 13 rows | GAD in Week 1 content_area + DLO | outline W1 carries same GAD line (`match:true`) | 200 |
| L2 section LP + GAD | `bea0799964cc22aae7abba1b` / — | failed `GENERATION_FAILED` | — | "A generated row for Learning Plan came back with empty required cells" (structural model transient; same path succeeded in L3) | n/a | none |
| L3 post-accept GAD | `99c41148bc923333c1c6c48a` / `prop_3052c5b282c24422c562c6bf` | done | LP 4 ops + **outline reprojection group** | GAD in content_area **and** DLO **and** activities **and** assessment of Weeks 16‑17 | only outline row 11 changed; `match:true` | 200 |
| L4 post-accept RAI | `b56a498b60a4022c4f1b3c8a` / `prop_12222e82835a7fc8958069d9` | done | LP 3 ops + reprojection group | RAI in content_area + DLO + assessment; **no** ALREADY_SATISFIED / INVALID_PLAN | only outline row 11 changed; `match:true` | 200 |
| L5 LP+outline RAI | `730b036951be6848d6ab1734` / `prop_67bfcbd256523b935de2f7ee` | done | LP 12 + outline 12 REGENERATE | RAI in Week 1 content + DLO | projectScheduledOutline group; Week 1 match | 200 |
| L6 week-targeted GAD | `605c119f5d9edca355d799e4` / `prop_1b28179826ce870ee6d0a768` | done | LP 2 ops + reprojection (sourceWeeks `["Weeks 6-7"]`) | GAD in Weeks 6‑7 content_area + DLO; no duplicated task line | **only** LP row 4 and outline row 4 changed | 200 |
| L7 natural phrasing | `d1e52da86ed5a59441a4e8d7` / `prop_6ffd845acf3aaa1790d6d3d7` | done | 9 groups, LP 13 rows | gender-responsive in Week 1 content + DLO; RAI in several weeks | Week 1 outline match | 200 |
| L8 SDG-only regression | `8a6d3d4663fe73644c9021d9` / — | failed `GENERATION_FAILED` | — | relevance guard judged the SDG-metadata wording off-subject before generation (P3‑10, explicitly out of scope); SDG-only path is covered by unit tests | n/a | none |
| L9 plain regression | `dff13c4ec542b62cbeed6931` / `prop_cc361b72349d7689aede82d3` | done | 9 groups, LP 13 rows | no GAD/RAI generated (control) | unchanged | 200 |
| L10 variance repeat GAD | `6eddac3754d95f61dc9c1e3f` / — | failed `INVALID_GENERATION` | — | first attempt ended in false `ALREADY_SATISFIED`; after hardening it failed honestly on a pre-existing `relatedPairs.sourceWeeks` >4 cap (no false ALREADY_SATISFIED) | n/a | none |

### Verbatim samples

**L3 — Week 16‑17 content_area (post-accept GAD, no broad rewrite)**
> Information Security, Ethics, and Basic Web Development / Information security concepts and
> threats / Ethical and societal impacts of modern computing, examined from a Gender and Development
> (GAD) perspective: gender-fair and inclusive language and imagery in digital content; equal access
> to and participation in computing and online services; online gender-based harassment and safety;
> and privacy of personal data across genders / Basic web development and web page creation /
> SDG Focus: (4) Quality Education; (9) Industry, Innovation and Infrastructure

**L3 — same week DLO**
> Describe information security concepts and common threats. Examine the ethical and societal
> impacts of modern computing from a Gender and Development perspective, including gender-fair and
> inclusive digital content, equitable access to computing and online services, online
> gender-based harassment and safety, and gender-sensitive handling of personal data. Apply basic
> web development techniques to create a web page.

**L4 — Week 16‑17 content_area + DLO (RAI)**
> … Responsible AI use and AI ethics in computing practice …
> … Evaluate responsible AI use and AI ethics considerations in computing practice.

**L6 — Weeks 6‑7 (week-targeted)**
> content_area: … Formatting, file-organization, and data-handling conventions / Gender and
> Development (GAD): gender-responsive design in computing projects
> DLO: … Apply gender-responsive design principles in planning computing projects that address the
> needs of diverse users.
> outline learning_content: identical to the content_area line above (row 4 only).

**Reprojection events (L3/L4/L6, verbatim)**
> `outline_reprojection: Projected 1 learning-plan week change(s) into Weeks 16-17 of course_outline.` (L3/L4)
> `outline_reprojection: Projected 1 learning-plan week change(s) into Weeks 6-7 of course_outline.` (L6)

### Preservation / invariants (post-apply)
- L3/L4: exactly **1/13** LP row and **1/13** outline row changed; pre-existing content retention
  **1.00** on the changed row; Week‑1 VMGO/overview/grading intact; **0** `CO\d+` in DLO or outline;
  no duplicated assessment line.
- L6: exactly **1/13** LP row and **1/13** outline row changed (retention 0.70 on the changed topic,
  all other weeks byte-identical); Week‑1 and CO invariants intact.
- L1/L7: GAD/RAI appear in content_area **and** DLO of the affected weeks; outline rows agree;
  Week‑1 orientation signals vmgo/overview/grading/orientation all true; 0 CO codes.
- L9 control: 0 GAD/RAI hits; Week‑1 intact; DLO `<ol>` on all non-CARE rows; 0 CO codes.

## 5. Remaining issues / caveats

1. **`<ol>` on bounded REFINE (deferred, out of scope):** L3 changed row 11 and L6 changed row 4
   DLO lost `<ol>` (still 3 valid outcomes, no CO codes). This is the pre-existing latent
   bounded-edit gap (FIX‑DESIGN P2‑7), not introduced here; normalization on REFINE was explicitly
   out of scope.
2. **Citations:** PCW JMC 2025‑03 / CHED CMO 01 s.2015 remain absent from the catalog; no policy
   citations were generated. Deferred as instructed.
3. **L8:** the relevance judge refused the SDG-metadata wording as off-subject (P3‑10 optional, not
   in scope); the SDG-only contract is verified by the unit suite, not live.
4. **L2:** structural "empty required cells" transient on a 1-row fresh clone; the same instruction
   on a populated baseline (L3) passed. No new code path involved.
5. **L10:** after hardening, the false `ALREADY_SATISFIED` is gone; the run now fails honestly on a
   pre-existing `relatedPairs.sourceWeeks` max-4 cap for a broad multi-week plan (unrelated to this
   change).
6. Concept extraction is structural and cap-limited; an instructor who names a theme only by an
   unrecognized single word would not get an authorized-theme signal. Prompt self-check still
   admits plainly phrased themes (L7).

## 6. Deploy / convergence / rollback

- Backend `bee11d78` is live on :5000 (PID 365864, fresh `node server.js` from parent checkout);
  health `GET /api/v1/book-lookup/healthz` → **200** with the QA session cookie.
- Parent local `main` fast-forwarded `9a4c15bf → bee11d78`; no force push. Remote `Agaseeyyy` and
  CI/CD (VPS) are relied upon after push; four visible refs (worktree `fix/week1-orientation`,
  local parent `main`, `remotes/Agaseeyyy/main`, and the pushed GitHub `main`) converge below.
- Rollback: `git revert bee11d78` then `git revert e1500335`, fast-forward parent main, push. No
  data migration, no `ai_config`, no draft migration to undo.
