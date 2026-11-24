# §115 — Temporary env-gated "assume-context" citation mode

**Owner decision, executed transparently.** The evidence floor is relaxed ONLY when `CITATION_ASSUME_CONTEXT=true`; the default keeps production byte-identical. Code commit `1bbbfc9a` (one revertible commit; amended twice before any push while live fixtures exposed two noise classes). HEAD before this work `a0b54025`; DB `syllabus_catalog_prod_clone_20261103`; source draft `cmwv2rcwh0002ucsek6y6vzdl` READ-ONLY (SHA-256 `db114da…6f93` unchanged on every clone). `:5000` PID **158815** was never touched; candidate `:5001` PID **189510** has been stopped. No applies, no `ai_config`/schema/template writes, no user-draft writes.

---

## 1. Flag and where it is read

| item | value |
|---|---|
| env flag | `CITATION_ASSUME_CONTEXT` — `false`/absent = OFF (default), `true` = ON |
| read at | `backend/src/modules/ai/references/topic-citation-planner.js` (`weekGapEnv("CITATION_ASSUME_CONTEXT", "false")`, per call, next to the week-gap flags) |
| enabled only when | week scope **and** not `exclusiveBooks` **and** no priority/selected books **and** value is literally `true` (case-insensitive) |
| where it acts | LP week rounds: §66 week-gap, the §114 unified fill-empty/fillMissing chain, the legacy component sweep and §113 relaxed pass — the term-claim pass runs **after all of them**, so a verified citation always wins |
| kill switch | remove the flag or set `false`, restart backend |

No production `.env` was edited. No flag appears in `backend/.env` of either checkout.

## 2. Exact acceptance algorithm

1. **Term list** — from the week's `component.phrase` (authored heading + bullets). HTML is stripped. Dotted names (`Node.js`, `Express.js`, `ASP.NET`) are captured whole first; then the text is split on non-alphanumeric characters. A token survives if lowercase length ≥4, or has a digit, or is camelCase (`CommonJS`), or is an all-caps acronym (`EJS`, `MVC`, `SQL`), or is in `SHORT_TECH = {npm, ejs, mvc, sql, api, css, html, xml, json, oop, crud}`. `STOPWORDS` wins over every rule. Bounded to 24 terms. `js`, `ui`, `ux`, `db` were deliberately excluded (dotted/full names cover them).
2. **STOPWORDS** (verbatim set) — design list plus scaffold found in authored prose:
   `views, view, pages, page, forms, form, design, basics, basic, overview, creating, create, using, used, first, fundamentals, introduction, intro, concepts, concept, handling, data, application, applications, project, projects, structure, testing, deployment, week, weeks, topic, topics, unit, units, module, modules, chapter, chapters, lesson, lessons, lecture, lectures, lab, labs, activity, activities, assignment, assignments, exercise, exercises, course, outcome, outcomes, objective, objectives, learning, instruction, instructional, assessment, review, exam, exams, quiz, quizzes, orientation, examples, example, development, developing, building, build, making, make, start, starting, understanding, working, through, part, parts, section, sections, summary, session, sessions, term, terms, research, study, studies, material, materials, guide, guides, web, website, websites, webpage, internet, server, servers, request, requests, response, responses, event, events, loop, loops, coding, program, programs, software, system, systems, technology, technologies, computer, computers, general, advanced, level, levels, skills, practice, practices, principles, methods, method, what, why, how, when, where, which, who, whom, whose, whether, that, this, these, those, them, they, their, there, here, such, with, without, within, from, into, onto, about, than, then, also, only, just, very, more, most, less, least, other, another, same, both, each, every, either, neither, many, much, several, some, any, all, installing, install, passing, creating, defining, listing, named, names, syntax, syntaxes, layout, layouts, partial, partials, render, rendering, loops, iteration, variable, variables, conditional, conditionals, statement, statements, parameter, parameters, query, queries, string, strings, folder, folders, file, files, image, images, schema, feature, features, planning`.
3. **Qualification** — a queued candidate qualifies if any distinctive term appears literally (case-insensitive, whole-token boundaries) in `title` (+`subtitle`), `description`, or any retained `book_chunk.content` of its record. First matching term/field is recorded; the matched span itself becomes the evidence quote (never invented).
4. **Ranking and cap** — qualifiers are sorted by the existing `book.similarity` (descending; deterministic id tie-break) and truncated at `MAX_SOURCES_PER_WEEK − alreadySupported` (≤3). The cap is re-checked at acceptance.
5. **Judge bypass** — `decide()`/§112 is never called for assumed entries; `method: "direct_phrase"`. Judge module and criteria strings are untouched.
6. **Mandatory marking** — each accepted week→source audit entry gets `assumed: true`, `assumedReason: "context_assume_term_match"`, `reason: 'assumed_context: matched "<term>" in record; not evidence-verified'`; the internal support/decision carry the same fields. Because shared row mappings are zod `.strict()` and `shared/` is off-limits, the durable marking rides on `assumeContext` in proposal-group metadata (`citationDiagnostics` channel) plus the event stream, not on the saved cell.
7. **Transparency event** (type `grounding_gap`, exact wording):
   `Assumed-context match for <week>: "<title>" matched on "<term>" (evidence floor relaxed).`
   Plus one `citation_reuse` summary event when any acceptance occurred.
8. **Rails still applying** — ≤3/week, no duplicate book per week, CARE/orientation excluded by the existing classification gate, additivity (only saved-empty, non-CARE rows are writable), Week-17 row unchanged, bibliography caps/selector unchanged, selection/exclusivity/unavailable/budget guards retained. No qualifying candidate ⇒ the week stays empty.

## 3. Diff summary (`1bbbfc9a`, 4 files, +518/−3)

| file | change |
|---|---|
| `backend/src/modules/ai/references/assume-context-citation.js` (new) | tokenizer, stopword set, boundary matcher, similarity ranking, audit-marked support builder |
| `backend/src/modules/ai/references/topic-citation-planner.js` | flag read; candidate-pool capture in week-gap/relaxed/sweep rounds; LAST-resort acceptance block; event + summary audit |
| `backend/src/modules/ai/generation/reference-postprocess.js` | carries `assumeContext` into existing proposal diagnostics (7 lines) |
| `backend/tests/ai-assume-context.test.js` (new) | 7 focused tests |

Untouched: `evaluate-topic-evidence.js`, embeddings/retrieval scoring, `shared/`, selected-book admission gates, production `.env`.

## 4. Tests

Flag **OFF** (default) — all pinning suites green, byte-identical behavior:

| suite | pass |
|---|---|
| `ai-topic-evidence-evaluation` | 26 |
| `ai-week-gap-discovery` | 29 |
| `ai-citation-selection-refusals` | 48 |
| `ai-no-reviewable-changes-fix` | 14 |
| `ai-scaled-citation-cap` | 9 |
| `ai-citation-unified-chain` | 9 |
| **new** `ai-assume-context` | 7 (flag ON paths) |

New suite covers: (a) term-claim acceptance with exact markings + transparency event; (b) generic/question-word/`syntax`/`layout`-only records do not qualify; (c) ≤3 cap; (d) additivity/populated cell byte-identical; (e) flag OFF ⇒ bypass helper invoked **0** times; (f) flag ON/OFF replay spends the **same** judge calls (assumed entries spend none); (g) §112 criterion strings byte-identical. `npx eslint` clean on all four files. No full suite (shared/ untouched).

## 5. Live runs (candidate `:5001`, flag ON, fresh clones)

Harness: `test-records/assume-context/{clone,run}.cjs` (mirrors §114 U1b). Payload `mode:"segment"`, `auto:false`, `includeKeys:["course_outcomes","learning_plan"]`, instruction *“Fill every empty cell in Course Outcomes and Learning Plan without changing existing content.”*

| run | clone | job | proposal | terminal | judge/budget (verbatim `citation_plan`) |
|---|---|---|---|---|---|
| L1 | `assume_l1c_web3` | `dfcf3fd9dd4baaf4c60e1930` | `prop_68a5c68f78fa9363e72d170c` | `done` | `10 complete, 0 partial, 0 without support, 0 uncovered component(s). … Assessment calls: 22/32; elapsed 58s/240s.` |
| L2 | `assume_l2c_web3` | `c732d5edbe67e0a226c30e85` | `prop_353a9a857c2d531801ac9d72` | `done` | `10 complete, 0 partial, 0 without support, 0 uncovered component(s). … Assessment calls: 24/32; elapsed 66s/240s.` |

Both have `assumeContext` in the `learning_plan` group metadata; no applies. Full machine-readable receipts: `receipts.json` (every row, verbatim cell, every entry and event).

### L1 — assumed cells (verbatim citation text → term → marking)

**Week 2 – 3 — ASSUMED (3 sources; evaluation-floor relaxed)**

> Indo-continental Academic Publishers. 2025. Full-Stack Web Development: A Comprehensive Guide by Mrs. Swathi Kotturu, Dr. V. Veerabhadram, Mrs. Kiranmai Vanaparthi, Dr. A. Manikandan. Zenodo (CERN European Organization for Nuclear Research). https://doi.org/10.5281/zenodo.17797670.
>
> Frank W. Zammetti. 2022. Modern Full-Stack Development. Apress eBooks. https://doi.org/10.1007/978-1-4842-8811-5.
>
> Sufyan bin Uzayr. 2022. Getting the Most out of Node.js Frameworks. CRC Press eBooks. https://doi.org/10.1201/9781003203711.

| source | term (field) | marking |
|---|---|---|
| Full-Stack Web Development (owner's candidate) | `node.js` (description) | `assumed:true`, `assumedReason:"context_assume_term_match"`, `assumed_context: matched "node.js" in record; not evidence-verified` |
| Modern Full-Stack Development | `node` (description) | same form, `node` |
| Getting the Most out of Node.js Frameworks | `node.js` (title) | same form, `node.js` |

**Week 4 — ASSUMED (3 sources)**

> Indo-continental Academic Publishers. 2025. Full-Stack Web Development: A Comprehensive Guide by Mrs. Swathi Kotturu, Dr. V. Veerabhadram, Mrs. Kiranmai Vanaparthi, Dr. A. Manikandan. Zenodo (CERN European Organization for Nuclear Research). https://doi.org/10.5281/zenodo.17797670.
>
> Guillermo Augusto Bocangel Weydert et al. 2024. Desarrollo de soluciones Web: JavaScript, Node.js, Express, MySQL. https://doi.org/10.22533/at.ed.077242009.
>
> Carl Rippon. 2025. Learn react with TypeScript a beginner's guide to building real-world, production-ready web apps with react 19 and TypeScript, third edition. https://portal.igpublish.com/iglibrary/search/PACKT0007852.html.

| source | term (field) | marking |
|---|---|---|
| Full-Stack Web Development | `express` (description) | `assumed:true` / `context_assume_term_match` / `assumed_context: matched "express" in record; not evidence-verified` |
| Desarrollo de soluciones Web … | `express` (title) | same form, `express` |
| Learn react with TypeScript … | `routing` (description) | same form, `routing` |

**Week 7 – 8 — ASSUMED (1 source; see caveat C1)**

> Donahoe, Lee. 2022. Learn enough HTML, CSS and layout to be dangerous. Pearson/Addison-Wesley. https://library.cspc.edu.ph/cgi-bin/koha/opac-detail.pl?biblionumber=30397.

| source | term (field) | marking |
|---|---|---|
| Learn enough HTML, CSS and layout to be dangerous | `templating` (title field / subtitle) | `assumed:true` / `context_assume_term_match` / `assumed_context: matched "templating" in record; not evidence-verified` |

Verbatim L1 transparency events (all `grounding_gap`):

```
Assumed-context match for Week 2 – 3: "Full-Stack Web Development: A Comprehensive Guide by Mrs. Swathi Kotturu, Dr. V. Veerabhadram, Mrs. Kiranmai Vanaparthi, Dr. A. Manikandan" matched on "node.js" (evidence floor relaxed).
Assumed-context match for Week 2 – 3: "Modern Full-Stack Development" matched on "node" (evidence floor relaxed).
Assumed-context match for Week 2 – 3: "Getting the Most out of Node.js Frameworks" matched on "node.js" (evidence floor relaxed).
Assumed-context match for Week 4: "Full-Stack Web Development: A Comprehensive Guide by Mrs. Swathi Kotturu, Dr. V. Veerabhadram, Mrs. Kiranmai Vanaparthi, Dr. A. Manikandan" matched on "express" (evidence floor relaxed).
Assumed-context match for Week 4: "Desarrollo de soluciones Web: JavaScript, Node.js, Express, MySQL" matched on "express" (evidence floor relaxed).
Assumed-context match for Week 4: "Learn react with TypeScript a beginner's guide to building real-world, production-ready web apps with react 19 and TypeScript, third edition" matched on "routing" (evidence floor relaxed).
Assumed-context match for Week 7 – 8: "Learn enough HTML, CSS and layout to be dangerous" matched on "templating" (evidence floor relaxed).
```
plus `citation_reuse`: `Assumed-context term claims (§115, env-gated): 3 still-empty week(s), 7 source(s) accepted by distinctive-term claim WITHOUT the §112 evidence judge; every one is marked assumed_context in the proposal diagnostics.`

### L2 — variance / second look

**Week 2 – 3 — VERIFIED this run (judge `semantic_judgment`, basis `catalog_contents`, quote `6.2 Understanding NPM & Packages`), cell:**

> Indo-continental Academic Publishers. 2025. Full-Stack Web Development: A Comprehensive Guide by Mrs. Swathi Kotturu, Dr. V. Veerabhadram, Mrs. Kiranmai Vanaparthi, Dr. A. Manikandan. Zenodo (CERN European Organization for Nuclear Research). https://doi.org/10.5281/zenodo.17797670.

No assume entry/event for this week. **Week 4 — ASSUMED** (same three citations and terms as L1: `express` Full-Stack + Desarrollo, `routing` React/TypeScript). **Week 7 – 8 — ASSUMED** (same `templating` source as L1). Verbatim L2 transparency events:

```
Assumed-context match for Week 4: "Desarrollo de soluciones Web: JavaScript, Node.js, Express, MySQL" matched on "express" (evidence floor relaxed).
Assumed-context match for Week 4: "Full-Stack Web Development: A Comprehensive Guide by Mrs. Swathi Kotturu, Dr. V. Veerabhadram, Mrs. Kiranmai Vanaparthi, Dr. A. Manikandan" matched on "express" (evidence floor relaxed).
Assumed-context match for Week 4: "Learn react with TypeScript a beginner's guide to building real-world, production-ready web apps with react 19 and TypeScript, third edition" matched on "routing" (evidence floor relaxed).
Assumed-context match for Week 7 – 8: "Learn enough HTML, CSS and layout to be dangerous" matched on "templating" (evidence floor relaxed).
```

### Weeks that moved vs stayed unchanged

- **Moved by assume mode:** Weeks 2–3 (L1 only; L2 verified the same book), Week 4 (both runs), Week 7–8 (both runs, but see C1).
- **Never touched by assume mode:** Week 1, 5–6, 10–11, 12, 13–14, 15–16, 17–18 keep their normal verified citations (identical mechanism to §114); Week 9 and Week 19 are CARE rows and stay empty. Week 17–18 citation set retained. Per-week cap ≤3 everywhere.
- **Nondeterminism:** the verified-vs-assumed split and the co-cited books rotate week to week (L1 Weeks 2–3 = 3 assumed; L2 Weeks 2–3 = 1 verified; L1/L2 Week 4 = 3 assumed in different rank order). The owner's target Full-Stack record appeared on Week 4 in **both** runs and on Weeks 2–3 in L1. Ranking is by live vector similarity and discovery snapshots, which vary between runs. Do not promise identical cells in a demo.

## 6. Deploy state and exact flip/rollback

- One code commit `1bbbfc9a` on `fix/concept-match-judge-tier`; flag default OFF ⇒ production-inert. This docs commit follows. Remote `Agaseeyyy/main` at `a0b54025` before push; fetch, clean FF push (no force), then merge into the parent checkout's `main` (user work preserved).
- **No production restart in this task.** `:5000` PID 158815 kept running its current process; `healthz 200` before and after. Candidate `:5001` was started with inline `PORT=5001 CITATION_ASSUME_CONTEXT=true` from the feature worktree backend (its `.env` has the same DB URL as the parent), verified via `/proc/<pid>/fd/{1,2}` → `/tmp/opencode/assume-backend.log`, and stopped after L1/L2.
- **To flip production (owner's explicit go decision after reviewing receipts):** add `CITATION_ASSUME_CONTEXT=true` to the **parent** `backend/.env`, then restart `:5000`. Verify `/api/v1/book-lookup/healthz` → 200 and check the events panel for `Assumed-context match …`.
- **Kill switch / rollback:** remove the flag (or set `false`) in `backend/.env` and restart `:5000`; or `git revert <code commit>` (removes helper, flag, markings and tests). Docs commits may stay.

## 7. Caveats

- **C1 — Week 7–8 is not EJS-empty.** The authored text contains “Introduction to EJS Templating”; `templating` is an explicitly design-listed distinctive term, and one catalog record has it in its title field. The mode therefore accepts that ONE book. It is **not** an EJS-capability claim. If the owner wants that cell strictly empty, add `templating` to STOPWORDS and re-run; the current code follows the approved term list.
- **C2 — Assumption is a claim, not evidence.** The citation cell renders exactly like a verified citation. The honesty lives in the `assumeContext` markings in proposal diagnostics and the visible `grounding_gap` events; there is no indicator inside the rendered cell text (schema-valid row mapping constraint).
- **C3 — Two noise iterations were caught live and fixed before the final run.** `pre-stopword-fix/` contains L1 where “What is EJS?” admitted books on the token `what`; `pre-final-stopwords/` contains L1 where `syntax`/`layouts` admitted unrelated books. Final STOPWORDS excludes both classes; the new unit test pins them.
- **C4 — Library scope.** Selected/exclusive-book admission gates (§115 predecessor test) are unchanged; this mode does not rescue that route. No full test suite run (shared/ untouched; focused suites listed above).
