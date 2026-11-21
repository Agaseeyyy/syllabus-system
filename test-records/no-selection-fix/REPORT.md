# §77 — no-selection discovery fix (anchored gate topics + deterministic week gap)

Repo `syllabus-system-book-selection` (worktree of `syllabus-system`), base HEAD
`2db39813`. DB `syllabus_catalog_prod_clone_20261103` (read-only offline; live calls only
created proposal records on the TEST fixture `title_gate_fix_ita315_week67`). Backend
:5000 (parent) / :5001 (temporary fixed-code worker, stopped after verification),
frontend :3000. No apply, no user-draft write, no `ai_config`, no migrations.

## 1. Diff summary

| File | Change |
|---|---|
| `src/modules/ai/generation/reference-gate-topics.js` (new) | shared `referenceGateTopicLines(contents, structure, course, description)` — anchored, resolved learning-plan row lines for the catalog subject gate. Reuses `collectPlanTopics` + `anchoredTopicTexts`; fails open to `[]`. |
| `src/modules/ai/ai.service.js` | `collectAnchoredOutlineTopicTexts` delegates to the shared helper (D verification; identical semantics). |
| `src/modules/ai/generation/operation-run.js` | **production v3 path** — the model-facing `lookupBook` tool now receives `topicLines: referenceGateTopicLines(workingContents, …)`. This is the tool that actually rejected the model's queries in the reproduced job (the parent plan named `update-run.js`, but production `operationVersion=3` delegates here). |
| `src/modules/ai/generation/update-run.js` | v2 bounded path — both the pre-compute tool (`append_references`) and the model-facing delta tool now receive the anchored `topicLines`. |
| `src/modules/ai/references/topic-citation-planner.js` | B — widened the §66 `weekGapDiscovery` gate with `noSelectionWeekAdd` (scoped week add, no instructor selection); relaxed only the ordering-dependent `sawCandidate` condition for that path; final `selectCitationSources` required-target set includes supported discoveries while preserving general readings. |
| `src/modules/ai/generation/reference-postprocess.js` | passes `noSelectionWeekAdd` from the two week-add callers, guarded by `!exclusiveBooks`, empty `priorityBooks`, empty `selectedWebSources`, and named/scoped rows. |

**Unchanged:** `SUBJECT_MIN_SIMILARITY=0.35`, `DRAFT_TOPIC_ANCHOR_MIN_SIMILARITY=0.20`,
`COMPOUND_COMPONENT_MIN_SIMILARITY=0.25`; evidence gate, `catalog_title` rule, §76
selector, `selectCitationSources` diversity/quota rules, week-gap caps/kill switch.

## 2. Gate before / after (real embeddings, fixture ITA 315)

| Query | description-only gate | with anchored Week 6–7 row line |
|---|---|---|
| `needs assessment user requirements evaluation criteria` | **0.3429 → REJECTED (34%)** | **0.6478** (production HTML-laden line; 0.5987 for the whitespace-stripped line) |
| `critical appraisal of published research scholarly works evaluation` | 0.2984 → rejected (30%) | 0.5462 |
| `underwater basket weaving of medieval manuscripts` (control) | — | **0.21 → still REJECTED** |

Vectors captured from the real `Xenova/all-MiniLM-L6-v2` model into
`gate-embeddings.json`; unit tests replay them deterministically and assert the source
constants are unchanged. Anchor check: the Week 6–7 line scores 0.5387 against the
course description (floor 0.20), so only course-anchored lines join the gate set.

## 3. Discovery trace (query → candidates → chosen)

- Reproduced failure (HEAD): two on-topic queries rejected at the gate; model degraded to
  generic research-methods queries, chose Harris, evidence gate refused
  (`catalog_title`/`title_not_explicit`), 0 operations, `unsupported_selection`.
- After D, L1 live: `stakeholder needs assessment requirements engineering user needs
  evaluation criteria` → 13+14+11 matching records, 3 course-relevant candidates;
  `critical appraisal of published research quality in computing` → 8 candidates.
  No query rejection. Week-gap replay (B) also fired: 1 still-empty week, 3 top-ranked
  candidates replayed through the existing reviewer.
- Real discovery pool captured for the exact 292-char Week 6–7 scope
  (`week67-semantic-top12.json`): *Case studies in needs assessment*
  `cmu1poagp0c6lf18kcsys135p` at semantic rank #1 (0.5174) with the real code embedder
  (rank #9 in the parent's separate ONNX replay; the short on-topic query has it at
  discovery rank #2, sim 0.7380).
- Offline E2E (real planner + real production judge, catalog boundary stubbed with the
  captured real pool, model's wrong book attached as a proposal): week-gap staged and
  judged the real pool, the §76 selector chose the MARC-520 description, the evidence
  gate returned `supported`/`partial_component`, and the selector installed one
  citation. Trace result in `offline-e2e-result.json`.

## 4. Offline end-to-end

`offline-e2e.cjs` → `offline-e2e-result.json`:

- instruction exact; `selectedBookIds: []` (only a model proposal, Harris);
- `weekGapDiscovery.weeksAttempted ≥ 1`, `supportedBookIds:
  ['cmu1poagp0c6lf18kcsys135p']`, status `complete`;
- one rendered citation: `Russ-Eft et al. 2020. Case studies in needs assessment. SAGE. …`;
- control week (no matching book, deterministic reject judge): status `unavailable`,
  0 citations, 0 supported books — **no fabrication**.

## 5. Tests / gates

| Gate | Result |
|---|---|
| Focused 12 suites (`focused.tap`) | 313 tests, 311 pass, **2 fail** — both already in `final2-failures.txt` → **zero new** |
| FULL backend `npm test` (`backend-full.tap`) | 1810 tests, 1765 pass, 38 fail, 7 skipped — failure-name diff vs `test-records/retest-r12/final2-failures.txt`: **`comm -23` empty (zero new), `comm -13` empty (zero missing)** |
| eslint changed files | 6 errors, all pre-existing (5 in `reference-postprocess.js`, 1 `no-unsafe-finally` in the planner); HEAD copies produce the identical 6 → **zero new** |
| New unit tests | D: 6/6 pass; B: 5/5 pass (plus the 22 pre-existing week-gap tests) |

Failure-name files: `focused-failures.txt`, `backend-full-failures.txt`.

## 6. Live verification (TEST FIXTURE ONLY, 3/3 runs used)

Driver `live-run.mjs`; payloads, polls, summaries and backend log slice under `live/`.
`selectedBookIds: []`, `exclusiveBooks: false`, `mode: full`, exact prompt
`add reference citation for week 6-7 in the learning plan`.

| Run | Job / Proposal | Terminal | Outcome |
|---|---|---|---|
| L1 | `b069045d788051e96a8b0808` / `prop_88b1709eb14164ad58139a40` | `done` | **1 verified operation**; Week 6–7 `references` `"" → Russ-Eft/Sleezer 2020, <em>Case studies in needs assessment</em>, SAGE` (biblionumber 11734); no `unsupported_selection`; §66 week-gap event fired (1 week, 3 candidates replayed). |
| L2 | `ae65d26ebb1d5f9b57f328e8` / `prop_140827108a7e656f72afe7dc` | `done` | 1 verified operation; Week 6–7 `"" → Dane 2023, <em>Evaluating research</em>, SAGE` (biblionumber 29283); no `unsupported_selection`; §66 fired. |
| L3 | `d1b28d52cbc48557b6fff1ea` / `prop_92573f1c814a7cda8d1fec1e` | `done` | control `add reference citation for week 10` (CARE week): no §66 event, no forced deterministic citation; the model itself attached a real catalog book (Oates et al. 2022, *Researching Information Systems and Computing*), which the evidence gate accepted. |

Screenshot: `live/L1-ui-sam.png` (fixture ITA 315 editor). The UI stayed on the top
section; the Week 6–7 row diff is taken verbatim from the job's suggestion.

## 7. Honest caveats

- **Judge variance:** L1 installed *Case studies in needs assessment*; L2 installed
  *Evaluating research* (accepted by the live production judge in this run, although the
  §76 offline single-case judge had refused it 0/3). Both are real, evidence-gated,
  verified catalog citations with one operation and no unsupported selection; the exact
  book is not deterministic across live sessions.
- **Partial subtopic coverage:** *Case studies* anchors only subtopic 1 (needs
  assessment); subtopics 2–4 (requirements/evaluation criteria, computing scholarly-work
  appraisal, critical appraisal) still need real catalog records with chapter-level
  evidence. It is not presented as full-week coverage.
- **L3 control** did not produce an empty cell: with week 10 (CARE) the model voluntarily
  supplied a course-relevant catalog book and the gate accepted it. Importantly, no
  deterministic week-gap citation was forced (no §66 event) and nothing was fabricated —
  the citation resolves to a real catalog record. The offline control (no matching book)
  did stay uncited.
- Live generation only created proposals; no draft was saved/applied. No `ai_config` or
  DB source change.

## 8. Deploy / git invariant

See `DEPLOY-VERIFY.md` (written after push/CI verification): feature = parent local
`main` = remote `Agaseeyyy/main` = VPS HEAD; pm2 `syllabus-system` ONLINE; healthz 200;
frontend 200. No history rewrite, no force push.
