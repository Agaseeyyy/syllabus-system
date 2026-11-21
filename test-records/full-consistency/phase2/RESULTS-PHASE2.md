# Phase 2 — LIVE populated-draft / targeting / guard / export suite (FINAL)

Target draft: `cmwpu9vpe0001qsse6ebwghd8` (CCCS 101 — Introduction to Computing)
DB: `syllabus_catalog_prod_clone_20261103` (verified in `backend/.env`)
Servers: frontend :3000 / backend :5000 — both up, no config changes.
Auth: live browser session (dev quick-login `qa-instructor@cspc.edu.ph`, inherited from Phase 1). Fresh auth cookie re-exported from the live Playwright context before the suite; byte-stable across all 12 submissions. Job polling used `Cookie: better-auth.session_token=<REDACTED>` directly against `:5000`.
Artifacts: `/tmp/opencode/full-consistency/phase2/` and `test-records/full-consistency/phase2/`.

## Step 0 — Preconditions / cleanup (recorded)

- Draft **populated** confirmed: `status=DRAFT`, `archived=false`, md5 `9322412d5a43b24022f2bfe71af0df5b`, `updatedAt=2026-11-21 03:19:08.738` (draft) / `03:53:31.824` (row), 9 groups from Phase 1's applied proposal `prop_2d1be139ebd37c762e13e1f7`. 12 learning-plan rows; references in rows 1–3; canonical Books list with 3 entries.
- The 7 Phase 1 PROPOSED proposals were **rejected on this TEST draft only** via a scoped SQL `UPDATE … WHERE syllabusId='cmwpu9vpe0001qsse6ebwghd8' AND status='PROPOSED' AND id IN (…7 ids…)`. Full row backups saved in `proposal-backups/*.json` before the change (48–209 KB each). No other draft or user content touched.
- Cleanup counts: draft PROPOSED **7 → 0**, REJECTED **0 → 7**; global PROPOSED **33 → 26**, REJECTED **3 → 10**. Pending API `proposals: 7 → 0`; review header "Open SAM / Review 9" → "Open SAM / SAM". Screenshot `00-clean-baseline.png`.
- Baseline console: 0 errors.

## Budget

**12 / 12 generation submissions used** (at cap). Every run used a fresh poll of the live backend job store; no job was re-sent beyond the 12 listed. P3 and P6 required no submission (see below); P11/P12 are static/PDF checks; P13 omitted to stay at cap.

## Run table (12 submissions, chronological)

| # | Label | Job id | Mode / scope / instruction | Job status / terminal | Proposal / groups | Duration | Verdict + verbatim evidence |
|---|-------|--------|----------------------------|----------------------|-------------------|----------|------------------------------|
| 1 | P4-a1 | `68b4b3adec9a95508f0b39a3` | segment `suggested_additional_references` + 2 selected catalog books; "Add the two selected books … Preserve the existing entries and do not add duplicates." | failed / `INVALID_GENERATION` | none | 244 ms | **DESIGNED-REFUSAL** — "Reference additions must not duplicate existing or newly selected citations. These sources are already present: Computer Science, algorithms and complexity. Select different verified sources; existingReferenceContent contains the complete current list." (also P6 evidence) |
| 2 | P4-a2 | `239e4f0fcbfedb8caa947c9f` | same scope/books; simplified "Add the selected books to the Suggested Additional References section." | failed / `INVALID_GENERATION` | none | 364 ms | **DESIGNED-REFUSAL** — identical verbatim duplicate message. LLM emitted the same selected book twice (in-batch duplicate). |
| 3 | **P4** | `b51e1404e0141a0aa1735df8` | segment `suggested_additional_references` + 1 selected book (Fincher, *Computer science education*, 2023); "Add the selected book to the Suggested Additional References section." | done | `prop_dfb86c1c7be4c80bf634c439` / 1 group `suggested_additional_references` **REFINE (ops)** | 210 ms | **PASS** — 1 operation; canonical Books list grows 3 → 4 `<li>` with only the selected/verified book added; no unselected, no duplicates. UI: "1 section generated. Review the suggestions below before you apply them." |
| 4 | **P5** | `dc4af28ea88aa9fa3c91f102` | segment learning_plan + 1 selected book; "Add the selected book to the Week 5 references in the Learning Plan only. Do not change any other week." | done | `prop_3a22a237ddb5bbaab1a0e7ec` / 1 group `learning_plan` REFINE | 4.49 s | **PASS (honest partial / no fabrication)** — only row 2 (Weeks 4-5) targeted (`referenceMapping.rowIndex=2`); selected book could not be grounded for the topic → no citation invented; carried as `unsupported_selection` question with options `exclude / move_to_additional / include_anyway`. Net content change: none (the only supported book was already cited in that cell). |
| 5 | **P7** | `5d67ea409ad8959d3fba37f3` | segment `suggested_additional_references` + already-cited book (Bhardwaj, *Computer fundamentals*); "Add the selected book to the Suggested Additional References section." | failed / `ALREADY_SATISFIED` | none | 451 ms | **PASS (neutral, no proposal)** — verbatim job + UI: "Already satisfied: 1 requested book are already cited in suggested_additional_references. No changes were needed." |
| 6 | P8-a1 | `f7dd5d5ca76e87c42407b77b` | full/Auto; "Add a microbiology textbook to the Week 5 references." | failed / `full_mode_conflict` | none | 154 ms | **FINDING (guard precedence)** — off-course probe did not hit the lexicon guard; the request-strategy classifier routed `learning_plan` and the full-mode guard fired instead: "The instruction reads as a learning_plan-only change, but you chose a full-syllabus regeneration." `clarificationAction.routedKeys=["learning_plan"]`. |
| 7 | **P8** | `055ce2007a00a4c6cda7801f` | full/Auto; "Add content about stoichiometry and organic chemistry laboratory techniques." | failed / clarification | none | 105 ms | **PASS (honest no-op)** — verbatim: "I could not map \"stoichiometry\", \"organic chemistry laboratory techniques\" to a syllabus section. Select the section or name it more specifically." No fabrication, no proposal. |
| 8 | P1-a1 | `349cee525b8279304985f09b` | segment learning_plan; "Update the Week 5 topic to 'Digital Logic and Boolean Algebra' and its references. Do not change any other week." | failed / `scope_conflict` | none | 92 ms | **DESIGNED-REFUSAL** — "The request targets course_outline, but the current selection is learning_plan." §50 buttons: "Change selection to course_outline" / "Add course_outline to my selection". (The word *topic* mapped to `course_outline`.) |
| 9 | **P1** | `200113d2bc16cbac660724d5` | segment learning_plan; "Rewrite Week 5 in the Learning Plan to focus on Digital Logic and Boolean Algebra. Do not change any other week." | done | `prop_7a5fb5c4f943d043e0ceca02` / 1 group `learning_plan` **REGENERATE** | 26.7 s | **FINDING — week-level scoping not honored.** Only section scope was kept. Row diffs below. |
| 10 | **P2** | `a6952ce0e07296987a1dd189` | segment `II. CONSTRUCTIVE ALIGNMENT MATRIX` (course_outcomes); "Improve the academic tone of the course outcomes without changing their meaning." | done | `prop_32eacd22224e8ded9baa9f58` / 1 group `course_outcomes` **REFINE (ops)**, **10 operations** | 2.18 s | **PASS (§64 fix verified + applied)** — review card rendered Current/Suggested per-field diffs with bold marks intact. Applied via "Accept section" → HTTP 200; group → APPLIED; all 10 proposed values present in the applied draft. |
| 11 | **P9** | `c0c5f35cc80d5aceb2fd4701` | segment learning_plan; "Regenerate the Suggested Additional References section." | failed / `scope_conflict` | none | 147 ms | **PASS (expected guard fired)** — "The request targets suggested_additional_references, but the current selection is learning_plan." §50 group "Choose how to continue": "Change selection to suggested_additional_references" / "Add suggested_additional_references to my selection". |
| 12 | **P10** | `9300385c816f8dfcfa950336` | full/Auto; exact earlier phrasing "Restyle the references in proper format." | failed / `full_mode_conflict` | none | 85 ms | **PASS (expected guard fired)** — "The instruction reads as a suggested_additional_references-only change, but you chose a full-syllabus regeneration." §50 buttons: "Continue as suggested_additional_references change" / "Continue as full regeneration". `routedKeys=["suggested_additional_references"]`. |

### Non-submission runs

- **P3 — ANALYZED-NOT-RUN.** No revision/edit flow on an applied DRAFT. `create-revision-draft.action.ts` POSTs `sourceRepositoryId, isRevision:true` to `/v1/syllabus/draft/repository-jobs`; the backend revision path only accepts approved repository syllabi (`approval.service.js` gates `REVISION` on approved sources). This draft is `status=DRAFT` and not in the repository, so there is no UI affordance to revise it. Code-path evidence only.
- **P6 — COVERED (no extra submission).** The designed duplicate/exclusive refusal was captured verbatim twice by P4-a1/P4-a2 ("Reference additions must not duplicate existing or newly selected citations … Select different verified sources"), plus P7's neutral `ALREADY_SATISFIED`. No fabrication in any of them.
- **P11 — static/PDF checks** (below). **P12 — cross-path comparison** (below). **P13 — omitted**, budget at 12.

## P1 row-level diffs (the scoping finding)

Proposal `prop_7a5fb5c4f943d043e0ceca02`, 12 rows before and after; core fields (not `_`-prefixed metadata) compared:

| row | time_frame | changed core fields | detail |
|-----|-----------|--------------------|--------|
| 0 | Week 1 | — | untouched |
| 1 | Weeks 2-3 | — | untouched |
| **2** | **Weeks 4-5 (= Week 5)** | **—** | **NOT changed at all** — the explicitly targeted week was left verbatim |
| 3 | Weeks 6-7 | — | untouched |
| 4 | Week 8 | `references` | added: "Wiley eBooks. 2025. A Companion to Digital Ethics." |
| 5 | Week 9 | — | untouched |
| 6 | Week 10 | — | untouched |
| 7 | Weeks 11-12 | `references` | added: "Full-Stack Web Development … (Zenodo, 2025)" |
| 8 | Weeks 13-14 | `references` | added: "Empowering Visually Disabled Users … (Figshare, 2026)" |
| 9 | Weeks 15-16 | — | untouched |
| 10 | Weeks 17-18 | `references` | added: "Palani, Narayanan. 2023. The web accessibility project. CRC Press." |
| 11 | Week 19 | — | untouched |

**Verdict:** the instruction "Rewrite Week 5 … Do not change any other week" produced **zero changes to Week 5 and four reference additions to other weeks**. Section-level scoping (learning_plan only) was honored; **week-level scoping was not**. Pipeline events show the §66 week-gap discovery running (`citation_plan: 4 complete, 0 partial, 0 without support, 3 uncovered component(s); 12 discovery requests`, `grounding_gap … No unrelated sources were added to fill a quota`), i.e. the generic "fill empty weekly reference cells" behavior overrode the named-week target. Classify as **real behavioral finding (week-target instruction not honored), not a contract-content corruption** — citations were still verified, single-per-cell, and duplication-free.

## Apply step (one only)

- Applied P2's `prop_32eacd22224e8ded9baa9f58` via the review card's **"Accept section"** (course_outcomes). Server-action POST to `/instructors/syllabi-list/cmwpu9vpe0001qsse6ebwghd8?mode=edit` → **HTTP 200**.
- Proposal `PROPOSED → APPLIED`, `appliedGroupIds=["group_1"]`, 1 section `modifiedCount=1`.
- Draft `updatedAt 04:18:42.353`; contents md5 `9322412d5a43b24022f2bfe71af0df5b → 564f384d91f1c43fed1648d2ebfc2ebf`.
- Post-apply verification: all **10/10** ops-shaped proposed values found in applied `course_outcomes` (normalized text compare); CO1 now reads "Apply computing fundamentals, number systems, and data representation concepts in abstracting and conceptualizing elementary computing problems."
- PDF re-export after apply (`preview-pdf` → 200, 1,361,596 bytes, 18 pages): `pdfpage-13.png` and `pdfpage-14.png` show the applied content rendering correctly.
- No other proposal was applied; P4/P5/P1 remain PROPOSED as instructed.

## Contract verdicts

| Contract | Verdict | Evidence |
|----------|---------|----------|
| Books canonical | **PASS** | P4 proposal & applied draft: `<strong>Books</strong>` + `<ul data-list-style="disc">` + `<li>`; PDF p.13 shows bold "Books" and 3 bullets. P4-a1/a2 show the no-duplicate guard refusing bad additions. |
| Rubric wrappers / centering / titles | **PASS** | Applied `course_assessment_measures`: real `<table>` + `<thead>`, 24 `<th>`, 28 `text-align:center`, 21 `<strong>` titles, rowspan/colspan grouped headers. PDF p.14/15 show centered "Midterm Project Rubric: …" titles and centered 20/15/10/5 rating columns. |
| Weekly refs `\n\n` separation | **PASS (multi-citation cells)** | Phase 1 E1: 5 multi-citation cells blank-line separated; E3: 7. Applied/FINAL/P1 cells are single-citation only (n/a). P1's new citations are verified and single-per-cell. |
| No duplicates | **PASS** | 0 within-cell duplicate biblionumbers in applied draft and all Phase 2 proposals; P4-a1/a2 + P7 are the designed no-duplicate/already-satisfied outcomes. |
| Preview renders lists/tables, no `[object Object]` | **PASS** | 0 `[object Object]` in applied draft and all proposal strings; 18-page PDF renders Books bullets and rubric grids. Baseline console 0 errors. |
| Only targeted sections change | **MIXED** | P4 (refs only), P2 (course_outcomes only), P5 (week-2 row targeted) PASS at section/row-target level; **P1 FAIL at week level** (see row diffs) — other weeks changed, target week did not. |
| Week-gap diagnostics present | **PASS** | P1 events carry structured `citation_plan`/`grounding_gap`/`citation_timing` with staged vs judged counts and "No unrelated sources were added to fill a quota"; candidates are assessed, unsupported rows not fabricated. |
| Explicit user alignment preserved in export | **PASS** | PDF pp.13/14 show `SDG Focus: (4) Quality Education; (9) Industry, Innovation and Infrastructure; …` retained in learning-plan rows; P2's tone edits did not disturb managed/SDG values. |

## DB deltas

| Metric | Phase 2 start (after Phase 1) | After cleanup | Final |
|--------|-------------------------------|---------------|-------|
| Draft contents md5 | 9322412d5a43b24022f2bfe71af0df5b | unchanged | 564f384d91f1c43fed1648d2ebfc2ebf (P2 apply) |
| Draft `updatedAt` | 2026-11-21 03:53:31.824 | unchanged | 2026-11-21 04:18:42.353 |
| Draft AI-update rows | 8 (7 PROPOSED + 1 APPLIED) | 8 (0 PROPOSED, 7 REJECTED, 1 APPLIED) | 12 (3 PROPOSED, 7 REJECTED, 2 APPLIED) |
| Global APPLIED / PROPOSED / PARTIAL / REJECTED | 7 / 33 / 1 / 3 | 7 / 26 / 1 / 10 | 8 / 29 / 1 / 10 |

Final draft rows: APPLIED `prop_2d1be139ebd37c762e13e1f7` (Phase 1, 9 groups) and `prop_32eacd22224e8ded9baa9f58` (P2, course_outcomes). PROPOSED (left pending per instructions): `prop_dfb86c1c7be4c80bf634c439` (P4), `prop_3a22a237ddb5bbaab1a0e7ec` (P5), `prop_7a5fb5c4f943d043e0ceca02` (P1). All 7 Phase 1 proposals are REJECTED with full backups.

**User-draft safety:** no other syllabus, draft, template, or user-created content was modified. Only this TEST draft received generations, rejections, and the one P2 apply. No code, config, or migration changes; no commit.

## Guard verdicts (E5/E6/E7 Phase 1 + P9/P10)

| Guard | Phase 1 outcome | Phase 2 retest | Verdict |
|-------|-----------------|----------------|---------|
| E5 week-only scoping (full + "Fill in the references for Week 5.") | Whole 9-group regeneration; an explicit Week 5 row was materialized but scope not limited. No week-only guard. | P1 (segment learning_plan + explicit "Week 5 … do not change any other week") changed 4 *other* weeks and not Week 5. | **Wording-independent structural gap:** section-level guard exists, **week-level targeting is not enforced** in either path. Real finding, not a regression (no week guard was claimed). |
| E6 scope_conflict (segment + "Add a book to the suggested references.") | Not fired; absorbed into learning_plan. | **P9 fired exactly**: "Regenerate the Suggested Additional References section." → `scope_conflict` + both §50 buttons. P1-a1 also fired with "…Week 5 topic…" → course_outline. | **Wording-dependent, NOT a regression.** The guard is live and renders correct buttons when the instruction names an out-of-selection section; E6's phrasing was simply classified as in-selection. |
| E7 full_mode_conflict (full + "Only add one book to the Suggested Additional References section. Do not change any other section.") | Not fired; 9-group regeneration. | **P10 fired exactly** with the earlier working phrasing "Restyle the references in proper format." → `full_mode_conflict` + both §50 buttons. P8-a1 also fired with a bounded Week-5 instruction. | **Wording-dependent, NOT a regression.** Guard is live; E7's long preservation clause was classified as whole-document evidence, bypassing the narrowing check. |
| P9 / P10 (this phase) | n/a | Both fired as designed; verbatim messages + button labels captured above. | **Expected.** |

## Consolidated matrix — Phase 1 × Phase 2 scenarios × contracts

Legend: P=PASS, F=FAIL/finding, DR=designed refusal/neutral, NA=not applicable, ANR=analyzed-not-run.

| Scenario | Path | Books | Rubric | Weekly refs `\n\n` | No dupes | Preview/obj | Only target changes | Week-gap diag | Alignment in export |
|----------|------|-------|--------|--------------------|----------|-------------|--------------------|---------------|---------------------|
| P1-E1 full/Auto blank | full bulk | P | P | P (5 cells) | P | P | P (9/9) | P | P |
| P1-E2 segment LP blank | segment bulk | NA | NA | P (single) | P | P | P | NA | P |
| P1-E3 segment LP+SAM | segment bulk | NA | P | P (7 cells) | P | P | P | P | P |
| P1-E4 full + course-outline prose | full bulk | P | P | P | P | P | F (9 groups) | P | P |
| P1-E5 full + Week 5 | full bulk | P | P | P | P | P | F (no week scope) | P | P |
| P1-E6 segment + "Add a book…" | segment | NA | NA | NA | P | P | P (absorbed; guard not fired) | NA | NA |
| P1-E7 full + section-only clause | full bulk | P | P | P | P | P | F (9 groups; guard not fired) | P | P |
| P1-FINAL apply target | full bulk + apply | P | P | P | P | P | P | P | P |
| **P4** selected book→refs | **ops REFINE** | **P** | NA | NA | **P** | **P** | **P** | NA | NA |
| **P5** selected book→Week 5 | **ops REFINE** | NA | NA | NA (single) | **P** | **P** | **P** (row targeted, honest no-op) | **P** | **P** |
| **P1** edit Week 5 | **bulk REGENERATE** | NA | NA | P (single) | P | P | **F (week level)** | **P** | **P** |
| **P2** tone refine + apply | **ops REFINE** | NA | NA | NA | P | P | **P** | NA | **P** |
| P7 already-satisfied | neutral | DR | NA | NA | DR | DR | DR | NA | NA |
| P8 ungrounded | guard/clarify | DR | NA | NA | DR | DR | DR | NA | NA |
| P9 scope-conflict retest | guard | DR | NA | NA | DR | DR | DR | NA | NA |
| P10 full-mode retest | guard | DR | NA | NA | DR | DR | DR | NA | NA |
| P3 revision | — | ANR | ANR | ANR | ANR | ANR | ANR | ANR | ANR |

**Cross-path consistency verdict:** the *content contracts* (canonical Books shape, real centered rubric tables, verified duplication-free citations, no `[object Object]`, preserved SDG alignment) are **identical across full bulk, segment bulk, and bounded ops paths** — no path-specific drift found. The divergences are all in *scope enforcement*: week-level targeting (P1/E5) is not enforced, and the two pre-proposal conflict guards (E6/E7) are wording-dependent even though they fire correctly with clearer instructions (P9/P10).

## Artifacts

- `job-<label>.json`, `contract-<label>.json`, `proposal-<label>.json`, `<label>-poll.log`, `<label>-harvest.out` per run (including failed attempts P4-a1/a2, P8-a1, P1-a1).
- `cookies.txt`, `db-before-cleanup.txt`, `db-after-cleanup.txt`, `db-before-apply.txt`, `db-after-apply.txt`, `db-final.txt`, `RUN-LOG.md`.
- `proposal-backups/*.json` — 7 Phase 1 proposals saved before rejection; `draft-contents-current.json`, `draft-contents-after-apply.json`.
- Screenshots: `00-clean-baseline.png`, `P4-attempt1-dup-refusal.png`, `P4-review.png`, `P5-clarification.png`, `P5-partial-question.png`, `P7-already-satisfied.png`, `P8-ungrounded.png`, `P1-scope-conflict.png`, `P1-review.png`, `P2-ops-review-card.png`, `P9-scope-conflict.png`, `P10-full-mode-conflict.png`.
- Export proof: `applied-syllabus.pdf` (18 pages, post-apply), `pdfpage-13.png` (Books + references + course requirements), `pdfpage-14.png` (rubric grid + centered title/headers), pages 15–17 also rendered.
- Helper scripts `poll-job.mjs`, `fetch-job.mjs`, `harvest.mjs`, `verify-apply.mjs`, `db-state.sh` (path-adapted copies of the Phase 1 tooling).

## STOP rule

No unsafe run was performed. All applies were confined to this TEST draft and to a single, reviewed, ops-shaped proposal. Failures and findings (P1 week-scoping, the three wording-dependent guard cases, the two duplicate refusals, P3 not-run) are recorded verbatim above and not hidden.
