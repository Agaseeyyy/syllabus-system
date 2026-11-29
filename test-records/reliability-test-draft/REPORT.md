# §133 — Citation gaps on the owner's empty-syllabus full/Auto test draft (read-only reliability analysis)

**Mode: READ-ONLY.** No source/config/`ai_config`/schema/template/draft change; no backend restart; no applies; no writes to the owner's draft. **0 controlled generation runs** (0/2 clone budget used). Repo `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`, HEAD **`0e6164d9`** (`Agaseeyyy/main` = feature, verified in both worktrees after `git fetch Agaseeyyy` — fetch produced no changes). DB `syllabus_catalog_prod_clone_20261103`. Backend `:5000` = PID **631761**, cwd `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend`, left running. Draft `cmwvz3p2n0002gxsea1ptvodo` is not on the off-limits list and was never written.

---

## 0. Evidence basis and log caveat

- Per-week facts come from the **verbatim `groups` JSON** of each `syllabus_ai_update` row (scratch dumps in `/tmp/opencode/fill-empty-perf/`), cross-joined on `rowId` ↔ `changes[]._rowId`. Machine-readable copy: `coverage-matrix.json` in this folder.
- Proposal metadata (ids, timestamps, statuses, requestIds) was re-queried read-only from the DB with `psql`.
- **Log evidence is stale/unavailable for tonight's runs:** live PID 631761 has `/proc/631761/fd/{1,2}` → `socket:[...]`; `/tmp/opencode/backend-main.log` was last written 18:03:28 (oracle-smoke only). No per-phase lines and no job IDs survive (jobStore is an in-process `Map`). The full/Auto mode is **inferred** from 9-group scope + empty draft; no `mode`/`instruction` is persisted.
- Historical `invalid_decision` diagnostics quoted in §3 are dated **Nov 16–23**, not tonight; they corroborate the live code path, they are not tonight's exact events.

---

## 1. Proposal enumeration (DB, read-only)

All three rows are the only `syllabus_ai_update` rows for this draft, all **PROPOSED / unapplied**, all based on the same empty draft state (`baseUpdatedAt` `2026-11-25T10:20:55.344Z`):

| Run | Proposal id | createdAt (UTC / PHT) | Status | requestId | Groups | LP rows |
|---|---|---|---|---|---|---:|
| full-1 | `prop_1e59ec728b39207b5808ad4a` | `10:23:54.269Z` / 18:23:54 | PROPOSED | `d302c7d6-bd72-4d89-bcf1-af015f379fa0` | 9 | 13 (11 non-CARE + 2 CARE) |
| full-2 | `prop_a5dee28605fe6902054c1e5a` | `10:28:49.003Z` / 18:28:49 | PROPOSED | `13769dc3-8050-4316-851a-9a994ff50311` | 9 | 14 (12 non-CARE + 2 CARE) |
| full-3 | `prop_4f2ff17967c34a586c7d612b` | `10:30:41.557Z` / 18:30:41 | PROPOSED | `b7caa313-f407-4741-aaed-188cf4dbb505` | 9 | 13 (11 non-CARE + 2 CARE) |

Draft `updatedAt` is still `10:20:55.344Z` (18:20:55 PHT) — **before all three runs**. Nothing was applied; the saved cells never changed. DB stores naive UTC in a `timestamp` column (session TZ `Asia/Singapore`), so `10:23:54.269` raw = 18:23:54 PHT.

Rescue-layer metadata per run:

| Run | weekGapDiscovery | relaxedSecondPass | assumeContext |
|---|---|---|---|
| full-1 | 26,102 ms, 3 weeks, 15 candidates, 0 timeouts | absent | ON — 3 entries, Week 1 only: `"computing"` (title), `"computing"` (title), `"recommendations"` (description) |
| full-2 | 19,296 ms, 3 weeks, 15 candidates | 22,527 ms, 2 weeks (Week 13, Weeks 14-15), 10 candidates, **`skippedReason: "total_budget_exhausted"`** | ON — 3 entries, Week 13 only: `"engineering"` (title), `"tools"` (description) ×2 |
| full-3 | 8,170 ms, **1 week** (Week 17), 5 candidates, 0 timeouts | **absent** | **absent** |

---

## 2. Per-run, per-week tables (verbatim)

CARE weeks are identified by `content_area = <p>CARE WEEK</p>` with `_sdgMapping.status = "none"` and an empty `references` cell — confirmed template markers (`backend/src/modules/templates/builder/docbuilder.js`, `.../analysis/prompt.js`, `backend/src/modules/ai/llm/prompts.js`, `frontend/src/modules/syllabus/utils/copilot-warnings.ts`). "Refs cell" = the generated `references` cell. Sources and quotes are verbatim from `referenceMapping[]`.

### full-1 — `prop_1e59ec…` (18:23:54 PHT)

| row | time_frame | topic (short) | refs cell | status | reason | sources (n) / evidence basis | judge verdict / verbatim quote |
|---:|---|---|---|---|---|---|---|
| 0 | Week 1 | Course Orientation; VMG/VMGO; computing discipline | 3 citations | `complete` | — | 3: *Toward Modern Models of Introductory Computing Courses…*, *THE COLLECTION OF PRACTICUM TASKS: C PROGRAMMING LANGUAGE, UNIX OS*, *Past, Present and Future of Computing Education Research* / `catalog_title`, `catalog_description` | week-gap judged **5/5 `unsupported`**, yet assume-context wrote citations: `method="direct_phrase"`, quotes `"Computing"`, `"Computing"`, `"recommendations"` |
| 1 | Weeks 2-3 | Computer System Components and Organization | 1 | `complete` | — | 1: *The architecture of computer hardware, systems software, & networking* / `catalog_title` | `"Computer architecture is concerned with the operational methods of the hardware; with the services provided by operating system software; with the acquisition, processing, storage, and output of data"` |
| 2 | Weeks 4-5 | Binary and Data Representation | 1 | `complete` | — | 1: *Computer systems and networking technology* / `catalog_contents` | `"Conversion between different number systems -- Integer and floating number representation"` |
| 3 | Week 6 | Networking Principles and Internet Protocols | 1 | `complete` | — | 1: *Computer fundamentals* / `catalog_description` | `"3. Fundamentals of computer networks -- 3.1 Models of computer networks -- 3.2 Types of computer network -- 3.3 Data communication media technology -- 3.4 Network topology"` |
| 4 | Weeks 7-8 | Cybersecurity, Malware Awareness, Digital Citizenship | 3 | `complete` | — | 3: *Cybersecurity threats, malware trends, and strategies*; *The cybersecurity playbook for modern enterprises*; *Human dimensions of cybersecurity* / `catalog_title`, `catalog_contents` | `"The evolution of malware -- Internet-based threats"`; `"This cybersecurity book starts by defining the modern security and regulatory landscape…"`; `"It describes the structure of the Internet and how it is compromised by malware…"` |
| 5 | Week 9 | Integration of Weeks 1-8 Lessons | 3 | `complete` | — | 3: *Introduction to computing systems*; *Introduction to computing*; *Computer fundamentals* / `catalog_title`, `catalog_contents` | 3 `semantic_judgment` quotes (bits & gates / goal-oriented computing / OS tasks) |
| 6 | Week 10 | CARE WEEK | EMPTY | `no mapping` | *(expected-empty)* | — | — |
| 7 | Weeks 11-12 | Computational Thinking and Problem Analysis | EMPTY | `unsupported` | **`no_supported_evidence`** | 0 / — | `not_suitable` — **"reviewed as different instructional meaning: Excerpt covers automata theory and algorithms; no treatment of problem decomposition, stepwise refinement, pseudocode formulation, or flowcharting with standard symbols."** (*Introduction to computer theory.*) |
| 8 | Weeks 13-14 | Software Engineering Tools and Responsible AI Use | EMPTY | `unsupported` | **`no_supported_evidence`** | 0 / — | `not_suitable` — **"reviewed as different instructional meaning: Excerpt covers automata theory and computational models; no treatment of IDEs, version control, AI prompt engineering, or self-directed learning logs."** (*Introduction to computer theory.*) |
| 9 | Weeks 15-16 | HTML5 and CSS Web Development Standards | EMPTY | `unsupported` | **`no_supported_evidence`** | 0 / — | `not_suitable` — **"reviewed as different instructional meaning: Excerpt covers automata theory and Turing machines; no treatment of HTML5 structure, CSS styling, web accessibility, or e-portfolio content organization."** (*Introduction to computer theory.*) |
| 10 | Week 17 | Integration of Weeks 11-16 Lessons | EMPTY | `unsupported` | **`no_supported_evidence`** | 0 / — | `not_suitable` — **"reviewed as different instructional meaning: Excerpt covers automata theory and algorithms only; no specific constituent concept of computational thinking, development tools, HTML5/CSS, or e-portfolio content is evidenced."**; **"The excerpt only gives a general catalog description of a computing-systems book (computer science, C, computer systems). It does not teach any specific constituent concept such as pseudocode/flowcharting, version control, HTML5/CSS accessibility, or e-portfolio content; only broad-field adjacency i…"** (*Introduction to computing systems*) |
| 11 | Week 18 | Comprehensive Integration of Course Lessons | 1 | `complete` | — | 1: *Computer fundamentals* / `catalog_description` | `"3. Fundamentals of computer networks -- 3.1 Models of computer networks…"` |
| 12 | Week 19 | CARE WEEK | EMPTY | `no mapping` | *(expected-empty)* | — | — |

**Coverage: 7/11 non-CARE weeks cited (64%); 4 empty (rows 7–10) — all honest `no_supported_evidence`.** (§132's summary table said 8; the per-week metadata gives 7.)

### full-2 — `prop_a5dee…` (18:28:49 PHT)

| row | time_frame | topic (short) | refs cell | status | reason | sources (n) / evidence basis | judge verdict / verbatim quote |
|---:|---|---|---|---|---|---|---|
| 0 | Week 1 | Course Orientation; VMG/VMGO | 1 | `complete` | — | 1: *Introduction to computing* / `catalog_description` | `"we can define computing to mean any goal-oriented activity requiring, benefiting from, or creating computers"` |
| 1 | Weeks 2-3 | History of Computing and Computer System Components | 1 | `complete` | — | 1: *Introduction to computing* / `catalog_description` | `"The electronic computer is one of the most important developments of the twentieth century"` |
| 2 | Weeks 4-5 | Data Representation and Number Systems | 1 | `complete` | — | 1: *Computer systems and networking technology* / `catalog_contents` | `"Conversion between different number systems -- Integer and floating number representation"` |
| 3 | Week 6 | Operating System Concepts | 1 | `complete` | — | 1: *The architecture of computer hardware…* / `catalog_contents` | `"Operating systems: an overview -- The user view of operating systems -- File management"` |
| 4 | Week 7 | Networking Principles and Internet Protocols | 1 | `complete` | — | 1: *Computer fundamentals* / `catalog_description` | `"3.2 Types of computer network -- 3.3 Data communication media technology -- 3.4 Network topology"` |
| 5 | Week 8 | Cybersecurity, Malware Awareness | 3 | `complete` | — | 3: *Principles of computer security*; *CompTIA CySA+*; *Cybersecurity threats, malware trends, and strategies* / `catalog_title`, `catalog_contents` | 3 `semantic_judgment` quotes |
| 6 | Week 9 | Integration of Midterm Topics | 1 | `complete` | — | 1: *Computer fundamentals* / `catalog_description` | `"The text covers a wide range of topics including computer components, operating systems, software and hardware interactions, computer networks, security measures…"` |
| 7 | Week 10 | CARE WEEK | EMPTY | `no mapping` | *(expected-empty)* | — | — |
| 8 | Weeks 11-12 | Computational Thinking, Pseudocode and Flowcharting | 2 | `complete` | — | 2: *Introduction to computer programming with java*; *C programming* / `catalog_contents` | `"Algorithms, pseudocode, and flowchart"`; `"Problem solving through flowcharts and algorithms"` |
| 9 | Week 13 | Software Engineering Tools | 3 | `complete` | — | 3: *Software design*; *AI Integration in Software Development and Operations*; *Software Engineering Made Easy* / `catalog_title`, `catalog_description` | relaxed pass judged **5/5 `unsupported`**, then assume-context wrote citations: `method="direct_phrase"`, quotes `"Engineering"`, `"tools"`, `"tools"` |
| 10 | Weeks 14-15 | Web Development Standards and Accessibility | 3 | `complete` | — | 3: *The web accessibility project*; *The Web Accessibility Project*; *Design for Web* / `catalog_title` | relaxed pass judged **3 `supported`**: `"The web accessibility project: development and testing best practices"`, `"curated resources support progressive skill development in HTML and CSS"`, `"Web Content Accessibility Guidelines (WCAG) is a global guide on accessibility recommendations"` |
| 11 | Weeks 16-17 | E-Portfolio Construction and Professional Reflection | EMPTY | `unsupported` | **`no_supported_evidence`** | 0 / — | `not_suitable` — **"reviewed as different instructional meaning: Catalog description covers computer fundamentals, operating systems, networks, security, graphics; no e-portfolio construction, accessible portfolio pages, heritage/technology needs, or professional reflection/development planning."** (*Computer fundamentals*) |
| 12 | Week 18 | Integration of Final Term Topics | EMPTY | `unsupported` | **`no_supported_evidence`** | 0 / — | `not_suitable` — **"reviewed as different instructional meaning: C++ programming catalog description covers language concepts, compilers, algorithms, data structures; no web standards/accessibility, responsible AI, version control practice, or professional ethics/development."** (*C++ programming*) |
| 13 | Week 19 | CARE WEEK | EMPTY | `no mapping` | *(expected-empty)* | — | — |

**Coverage: 10/12 non-CARE weeks cited (83%); 2 empty (rows 11–12) — both honest `no_supported_evidence`.** (§132 said 11; metadata gives 10.) The relaxed pass spent its 20 s budget on rows 9–10 and stopped with `total_budget_exhausted`; rows 11–12 never reached a rescue.

### full-3 — `prop_4f2ff…` (18:30:41 PHT)

| row | time_frame | topic (short) | refs cell | status | reason | sources (n) / evidence basis | judge verdict / verbatim quote |
|---:|---|---|---|---|---|---|---|
| 0 | Week 1 | Course Orientation; VMG/VMGO; computing discipline | EMPTY | `unavailable` | **`provider_unavailable`** | 0 / — | `unavailable` — **"review could not be completed (invalid decision)"** (*Introduction to computing*); gap phrase: *"Course Orientation; objectives (VMG/VMGO); The computing discipline and professional roles in computing"* |
| 1 | Weeks 2-3 | Computing History, Discipline and Professional Practice | 2 | `complete` | — | 2: *A Brief History of Computing*; *The History of Computing: A Very Short Introduction* / `catalog_title` | contains 1 `unavailable` reading: **"review could not be completed (invalid decision)"** (*Introduction to computing*) |
| 2 | Weeks 4-5 | Computer System Components and Hardware Organization | 2 | `complete` | — | 2: *The architecture of computer hardware…*; *Computer architecture and organization* / `catalog_title` | contains 1 `unavailable` reading (same message, *Modern computer architecture and organization*) |
| 3 | Weeks 6-7 | Binary and Data Representation; Operating System Concepts | 3 | `complete` | — | 3: *Operating systems*; *Principles of computer science*; *Computer System Architecture* / `catalog_contents`, `catalog_title`, `catalog_description` | contains 1 `unavailable` reading (same message) |
| 4 | Week 8 | Computational Thinking, Pseudocode and Flowcharting | EMPTY | `unavailable` | **`provider_unavailable`** | 0 / — | `unavailable` — **"review could not be completed (invalid decision)"** (*Introduction to computer programming with java*) |
| 5 | Week 9 | Integration of Computing Fundamentals and Computational Thinking | 3 | `complete` | — | 3: *Introduction to computer programming with java*; *The architecture of computer hardware…*; *The History of Computing…* / `catalog_contents`, `catalog_title` | contains 1 `unavailable` reading (same message) |
| 6 | Week 10 | CARE WEEK | EMPTY | `no mapping` | *(expected-empty)* | — | — |
| 7 | Weeks 11-12 | Networking, Internet Protocols and Cybersecurity Awareness | 3 | `complete` | — | 3: *Computer security* ×2, *Fundamentals of Cyber Security* / `catalog_title`, `catalog_contents`, `catalog_description` | contains 1 `unavailable` reading (same message) |
| 8 | Weeks 13-14 | Software Engineering Tools and Web Development Standards | EMPTY | `unavailable` | **`provider_unavailable`** | 0 / — | `unavailable` — **"review could not be completed (invalid decision)"** (*New perspectives on computer concepts*) |
| 9 | Weeks 15-16 | Digital Accessibility, Ethics and E-Portfolio Construction | EMPTY | `unavailable` | **`provider_unavailable`** | 0 / — | `unavailable` — **"review could not be completed (invalid decision)"** (*Principles of computer security*); PLUS a genuine `not_suitable` — **"reviewed as different instructional meaning: Catalog contents list only broad topics (web, digital security, software); no specific constituent concept such as digital accessibility practices, legal/social/professional issues, or e-portfolio construction is evidenced."** (*New perspectives on computer concepts*) |
| 10 | Week 17 | Self-Directed Learning and Professional Reflection | 2 | `complete` | — | 2: *Reflective teaching in early education*; *Reflective practice in social work* / `catalog_contents` | week-gap judged **2 `supported` / 3 `unsupported`**; contains 1 `unavailable` reading (same message) |
| 11 | Week 18 | Integration of Cybersecurity, Ethics, Accessibility and Web Standards | 1 | `complete` | — | 1: *Computer security* / `catalog_contents` | contains 2 `unavailable`/`not_suitable` readings (same messages) |
| 12 | Week 19 | CARE WEEK | EMPTY | `no mapping` | *(expected-empty)* | — | — |

**Coverage: 7/11 non-CARE weeks cited (64%); 4 empty (rows 0, 4, 8, 9) — all `provider_unavailable`.** (§132 said 8; metadata gives 7.) **Systemic signature:** **10 of 11 non-CARE rows** carry at least one `suitableReadings` entry with `verdict:"unavailable"`, `reason:"review could not be completed (invalid decision)"` — 10 invalid decisions in this one run. Only the 4 listed rows had no surviving supported candidate; the other 6 cited weeks also suffered invalid decisions but had other candidates that succeeded. No relaxed pass, no assume-context, and week-gap attempted only 1 week — the 4 failed weeks got **zero rescue**.

No gap in any of the three runs carries `shortlist_truncated`, `search_truncated`, or `budget_exhausted_*`; those labels belong to the fill draft (§132) / pre-§114 runs.

---

## 3. Classification

| Week cluster (by topic; labels rotate) | full-1 | full-2 | full-3 | Classification |
|---|---|---|---|---|
| Week 1 — Course Orientation / VMG/VMGO | complete (assume-context only) | complete (judged) | `provider_unavailable` | **Rotating refusal/variance** + **provider failure**; orientation is a legitimately-empty-capable week (fill draft's judge refused it 4/4: *"no course orientation, institutional VMG/VMGO, grading policies, or pre-assessment treatment."*) |
| Weeks 7-8 / Week 8 — Computational Thinking, Pseudocode, Flowcharting | complete | complete | `provider_unavailable` | **Rotating** — provider failure in one run only |
| Weeks 13-14 / Week 13 / Weeks 14-15 — Software Engineering Tools & Web Dev Standards | `no_supported_evidence` | complete (Week 13 via assume-context; Weeks 14-15 via relaxed pass) | `provider_unavailable` | **Rotating**; mixed honest refusal + provider failure + assume-context backfill |
| Weeks 15-16 / Weeks 16-17 — Digital Accessibility / E-Portfolio / integration | `no_supported_evidence` | `no_supported_evidence` | `provider_unavailable` | **Chronically uncovered in all 3 runs** (2 honest refusals + 1 provider failure) — the one persistent gap |
| Week 17 / Week 18 — final integration | Week 17 `no_supported_evidence`; Week 18 complete | both `no_supported_evidence` | both complete | **Rotating refusal/variance** — integration weeks covered 1–2 of 3 runs |
| Week 10 / Week 19 — CARE WEEK | `no mapping`, EMPTY | `no mapping`, EMPTY | `no mapping`, EMPTY | **Expected-empty** — template CARE markers in every plan; not a citation target |

**Consistent honest refusal:** none at the exact-week level — the refused set rotates every run. **At the topic level,** the accessibility/e-portfolio/integration cluster is refused in substance all three times, with evidence-based reasons ("only broad-field adjacency", "catalog contents establish metadata, not teaching"); those refusals are honest and stable in substance.

**Provider failure — what was unavailable:** not a network/LLM endpoint outage and not the search provider. It is the **assessor/judge LLM's decision payload** failing strict schema validation:

1. `backend/src/modules/ai/references/evaluate-topic-evidence.js:156-170` defines `decisionSchema`/`schema` with `.strict()`.
2. `safeParse` failure at `:230-235` → `{ verdict:"unavailable", reason:"invalid_decision" }` (logged as `[ai/references] invalid_decision …`).
3. `backend/src/modules/ai/references/topic-citation-planner.js:951/1160/1647/1983` set `item.sawUnavailable = true`.
4. `:2088` maps `sawUnavailable` → gap reason **`provider_unavailable`**; `:747` renders `"review could not be completed (invalid decision)"` (underscores → spaces).

**Exact reason payload (verbatim from full-3 metadata):**
```json
{"gaps":[{"reason":"provider_unavailable","status":"unavailable","componentId":"t1:c1","phrase":"Course Orientation; objectives (VMG/VMGO); The computing discipline and professional roles in computing"}]}
{"title":"Introduction to computing","verdict":"unavailable","reason":"review could not be completed (invalid decision)"}
```
The trigger is known and documented: discarded commit **`230289ac`** (Nov 7, *"fix(ai): strip redundant reason_* decision keys; label invalid decisions apart from outages"*) states — *"deepseek-flash intermittently appends a second reason field (reason_short, now reason_alt) to an otherwise complete assessor decision, and the strict schema discarded the whole verdict — 8 decisions in the last live run, four weeks lost to a gap labeled provider_unavailable."* A verbatim historical diagnostic (Nov 19–23 logs, e.g. `test-records/weekgap-topk/full-current.log`):
```
[ai/references] invalid_decision {"batchId":"8425af07-…","decisionIndex":1,"caseId":1,"receivedKeys":["id","verdict","quote","sameInstructionalMeaning","substantiveCoverage","coverageRelation","reason","reason_short"],"issues":[{"code":"unrecognized_keys","unexpectedKeys":["reason_short"]}],…,"received":{"verdict":{"preview":"supported"},…}}
```
Note the discarded decision's verdict was **`supported`** — real evidence was thrown away, not merely unjudged. That fix is on `discard/reason-alt-fix`, **not merged** at HEAD.

**Retryable?** Yes. The slip is nondeterministic model formatting: observed invalid-decision counts are **0 (full-1), 0 (full-2), 10 (full-3)**; the same four weeks are `complete` in other runs. A fresh run or a bounded same-run retry of the decision would very likely produce a conforming payload. It is **not** a persistent provider outage.

**Defects (not honest refusals):**
1. **`provider_unavailable` mislabel** (above) — a schema-validation failure wearing an outage label; fix exists but is unmerged.
2. **Assume-context backfill overrides honest refusals** — full-1 Week 1 and full-2 Week 13 were judged `unsupported`/`not_suitable`, then received citations from generic term matches (`"computing"`, `"recommendations"`, `"engineering"`, `"tools"`) with `method="direct_phrase"`, explicitly flagged `reason: "assumed_context: matched … in record; not evidence-verified"`. A refused week can silently flip to `complete` without new evidence.
3. **Rescue budget exhaustion** — full-2's relaxed pass stopped after 2 weeks with `total_budget_exhausted`; the two actually-empty weeks (rows 11–12) were never rescued.
4. **Rescue layers absent in full-3** — no relaxed pass, no assume-context, week-gap attempted 1/11 weeks; all four provider-failed weeks were left with no fallback.
5. **No memoization** — same topics re-judged each run; verdicts rotate (consistent with §132).
6. **All proposals unapplied** — the primary "draft still has no citations" false alarm (§132); nothing was accepted.
7. **Minor doc drift** — §132's per-run "complete weeks" counts (8/11/8) are each one higher than the metadata-verified counts (7/10/7).

---

## 4. Reliability verdict

| Run | Non-CARE rows cited | Empty non-CARE | Coverage | Cause of empties |
|---|---:|---:|---:|---|
| full-1 | 7/11 | 4 | **64%** | 4 honest `no_supported_evidence` |
| full-2 | 10/12 | 2 | **83%** | 2 honest `no_supported_evidence` |
| full-3 | 7/11 | 4 | **64%** | 4 `provider_unavailable` (invalid assessor decisions) |
| **Mean** | **8 / 11.3** | 3.3 | **≈70%** | — |

- **Chronically uncovered:** the accessibility / e-portfolio / final-integration cluster (Weeks 15–18 depending on the run) is empty in **all three** runs — twice by honest refusal, once by provider failure. The software-engineering/web-standards cluster is empty in 2 of 3; computational thinking in 1 of 3. Week 10 and Week 19 CARE weeks are always empty by design.
- **Run-to-run variance:** the empty set rotates completely — full-1 rows 7–10 → full-2 rows 11–12 → full-3 rows 0/4/8/9 — driven by nondeterministic judge verdicts, variable rescue-layer engagement, and the intermittent invalid-decision event. **No run reached 11/11 non-CARE coverage.**

**Will a fourth/repeat run fill the remaining weeks? No — not reliably.** A repeat run will almost certainly change *which* weeks are empty, not make all weeks cited. The chronic integration/e-portfolio topics were refused on specific evidence grounds in two separate runs and the catalog lacks tightly matching sources; those refusals are honest and stable in substance even as labels rotate. The `provider_unavailable` glitch should disappear on any given retry (base rate 1 of 3 runs; 0 invalid decisions in full-1/full-2), but the honest refusals will reappear elsewhere. Expect roughly **7–10 of 11 non-CARE weeks** per run, not 11/11.

**Trigger / retry likelihood for `provider_unavailable`:** an extra `reason_*` key from deepseek-flash breaking strict Zod validation — a transient output-formatting slip, **not** a provider outage. A same-run bounded retry or a fresh run is likely to fix it; however, because the fix (`230289ac`) is not on HEAD, any future run can reproduce it (observed ~1 in 3 runs).

**Optional controlled clone run: not performed.** The mechanism is already established deterministically from code + metadata (0/0/10 invalid decisions across three runs; the same weeks cited in other runs), so a fourth sample cannot discriminate "transient vs persistent" better than the existing proof. Avoided extra DB writes and preserved the read-only scope. 0/2 clone budget used.

---

## 5. Ranked remedies (no implementation)

| Rank | Remedy | Expected effect on coverage / reliability | Blast radius |
|---:|---|---|---|
| 1 | **Forward-port discarded fix `230289ac`**: strip redundant `reason_*` keys before strict validation and give malformed decisions their own `invalid_assessor_decision` reason | Removes the `provider_unavailable` mislabel; recovers valid `supported` verdicts that were discarded — up to **+4 weeks** in a full-3-like run, and correct diagnosis in every run | Low–medium: one validator + planner labels; branch reports scoped suite 147/147 |
| 2 | **Bounded same-run retry of invalid assessor decisions** (1 retry on schema failure before fail-closed) | Converts transient formatting slips into real verdicts without a whole new run | Low: bounded by existing call allowance; must exempt `budget_exhausted`/`model_unavailable` |
| 3 | **Surface decision failures distinctly from honest refusals in the UI and gap metadata** | Ends the false "provider outage" reading; makes `no_supported_evidence` vs `invalid_assessor_decision` actionable | Low: display + label only |
| 4 | **Ensure rescue reaches every still-empty week**: reserve relaxed-pass budget for all empties (full-2 skipped 2 weeks) and run a fallback on provider-failed weeks (full-3 had none) | +1–2 weeks/run; removes the "failure with zero rescue" case | Low–medium: budget constants / rescue ordering |
| 5 | **Memoize week-gap discoveries and refusal reasons** per draft/week/topic hash + catalog version | Stops re-judging rotating topics; stabilizes coverage; up to 60 s latency saving (§132) | Medium: cache invalidation on topic/book changes |
| 6 | **Strengthen candidate pools for the chronically uncovered integration / e-portfolio / HTML5 weeks** (compound §113 queries, web/oracle-assisted discovery, lower floor on unshaped weeks) | May convert honest refusals into citations where genuine evidence exists — the only lever on the persistent gap | Medium–high: more judge calls/time; oracle currently contributes 0 naturally (§131) |
| 7 | **Gate/annotate assume-context backfill**: label term-matched citations "assumed, not evidence-verified" and never let them overwrite a refused week | Preserves honest-refusal semantics; prevents fake `complete` weeks | Low–medium |
| 8 | **Honest "no citations expected" copy for CARE / orientation / scalar sections** | Removes category-error false alarms; 0 s | Low: copy only |
| 9 | **Surface PROPOSED-not-applied state per section** | Removes the dominant "draft still empty" false alarm (§132); 0 s | Low: UI + copy only |

Ranked by coverage impact: **1 + 2 > 4 > 6 > 5 > 3 > 7 > 8 > 9**.

---

## 6. Caveats

- Exact-run phase timings and job IDs are **unrecoverable** (socket-bound stdout, stale `backend-main.log`, in-process jobStore). All run-level facts here are verbatim proposal metadata, not reconstructed timings.
- Historical `invalid_decision` diagnostics (Nov 16–23) corroborate the failure mode but are not tonight's logs; the exact extra key for tonight (`reason_short` vs `reason_alt`) cannot be confirmed from surviving evidence.
- Full/Auto mode is inferred from 9-group scope + empty draft; no mode/instruction is persisted.
- Week labels/regenerated topics differ across runs (12/13/14 rows); "same week" comparisons are by `time_frame`/topic overlap, not identical labels.
- Local live backend `.env` has `CITATION_ASSUME_CONTEXT=true` **and `EVIDENCE_ORACLE_ENABLED=true`** (task brief said oracle OFF, §132 recorded both ON). However, **0 oracle-tagged sources/events** appear in all three proposals — consistent with §131's 0 natural contributions — so the flag did not influence these runs.
- DB timestamps: `timestamp` (naive UTC) with session TZ `Asia/Singapore`; UTC values shown with PHT conversion.
- 0 clone runs, 0 code/config/prod/draft writes, no applies, no restart, `:5000` PID 631761 untouched. Off-limits drafts were never referenced.
