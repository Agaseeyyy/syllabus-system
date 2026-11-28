# AI prompt flexibility audit — explicit Week 1 topics, style, add-to-Week-1 preservation, citation honesty

Repo: `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`
HEAD: `96dd8b06a65ef84ad71ae99bd8ccd8e631e6f6c0` (`fix/concept-match-judge-tier`)
Backend: `http://127.0.0.1:5000` (live, not restarted). Frontend: `http://localhost:3000`.
Date: 2026-11-29 (Asia/Manila).
QA actor: `qa-instructor@cspc.edu.ph` via `POST /api/auth/sign-in/email`; the raw `set-cookie` values were combined into a `Cookie:` request header. No cookie jar was used.

Scope discipline: read-only on source data and runtime code. Generation and acceptance ran only on disposable DRAFT clones with academic years prefixed `qa-prompt-`. The source ITA 315 draft (`dae_p2_e2`) and the neutral IT 101 draft (`cmwyup06w0002x9senft5wi4n`) were not modified; their hashes and `updatedAt` were checked before and after. No schema, migration, env, or runtime code was changed. Only this report is committed.

---

## Executive summary

- **Baseline A** (ITA 315, empty LP, `Create the learning plan for this course.`) produced 13 LP rows and **no GAD or AI in Week 1**. The course description/outcomes/outline alone did not satisfy the panel requirement.
- **Explicit B** (same ITA 315 context, exact content+style prompt) put **both GAD policy and Responsible Use of AI in Week 1** content and DLOs, with formal, concise, measurable wording. It also added GAD/RAI to Weeks 2–3 and GAD to Weeks 6–7, and it left the course outline unchanged.
- **Add C** first asked `Week 1 exists in more than one section. Which did you mean?` After selecting **Learning Plan**, it changed **only Week 1** — all 12 other LP rows and all 12 other outline rows were byte-identical — and reprojected the Week 1 change into the course outline. It inserted one combined topic and one combined DLO.
- **Neutral D** (IT 101) only partially followed the same explicit prompt: GAD reached Week 1, but **Responsible Use of AI was removed from the Week 1 topic/DLO** by the `week1_repaired` (`unsupported-intro`) guard and placed in Week 16 instead; Week 1 mentions RAI only in an assessment label.
- **Citations:** no citation line was fabricated. All cited lines resolve to real catalog books. But B marks its Week 1 row `complete`/`supported` with generic research-methods sources that never mention GAD/AI; C explicitly records a `grounding_gap` and preserves old citations without a coverage claim; none of the sample's three policy references (Omorog, JMC 2025-03, CHED CMO 01) appears. Policy claims are therefore uncited, not invented.
- **Verdict:** the explicit prompt is honored on the real ITA 315 course and on the add-to-Week-1 path, but it is **not reliable as a fresh-generation instruction on a neutral course**, and citation coverage for the new policy topics is incomplete.

---

## 1. What the panel requires, and the sample

The sample is `/home/agaseeyyy/Downloads/ITA-315-Methods-of-Research-in-Computing_Omorog_Ramizares_GAD-AI-VERSION.docx` (SHA-256 `36be2fff1a8f90e7b764b5bd8a19540f0586e9dbdec5fb82ff6c25c590eadfd4`, 1,406,360 bytes; extracted read-only). Week 1 in the sample has:

- **DLOs:** analyze the role/importance of computing research; evaluate ethical, inclusive, and gender-responsive practices; evaluate the appropriate and responsible use of Artificial Intelligence in academic and computing research.
- **Topics:** VMGO, course overview/requirements, grading system/classroom policies, **Responsible use of AI**, introduction to research in computing. The course outline's Week 1 additionally names **Introduction to Gender and Development (GAD), Gender Equality, Diversity, and Inclusion (GEDI) in Computing Research**.
- **Resources:** course syllabus, PowerPoint, LMS, **GAD Policy**.
- **Assessment:** attendance, participation, diagnostic activity.
- **References:** Omorog (2020) *Thesis and capstone project guidebook for the computing programs*; PCW–DepEd–CHED–TESDA JMC 2025-03; CHED CMO No. 01, s. 2015.

Exact extraction: `test-records/ai-prompt-flexibility/sample-week1-extract.json`.

The catalog has **no** Omorog (2020) record, **no** JMC 2025-03 record, and **no** CHED CMO 01 s.2015 record. It does contain one PCW-published *Magna Carta of Women* (2020) and generic GAD/AI-ethics books, but not the three policy references the sample uses. Any generated citation line naming Omorog/JMC/CMO 01 would therefore be unverifiable in this catalog.

---

## 2. Method

1. Snapshot the source drafts (content hash, `updatedAt`, LP/outline row counts).
2. Clone source drafts with `contents.learning_plan = []`, keeping course description, outcomes, outline, template, course, curriculum, and instructors. Clones are listed in `clones.json`.
3. Run each fresh scenario through `POST /api/v1/ai/generate-syllabus` with `mode:"full"`, `auto:true`, `withBookLookup:true`, `selectedBookIds:[]`, `exclusiveBooks:false` — the UI's Auto scope with no selected books. C2 instead used `mode:"segment"`, `includeKeys:["learning_plan"]`, `auto:false`, `contextSections` for the other sections, after the UI's section choice.
4. Poll the job, retain the full terminal JSON, all events, and the proposal. For accepted-baseline tests, apply the proposal the same way the UI does (`POST /api/v1/syllabus/:id/ai-updates/:proposalId/apply` with all group ids) and reload the draft.
5. For the add test, compare every LP row hash, the full course-outline hash, and every other section hash before/after. A row is "preserved" only if its complete JSON is byte-identical.
6. Audit row 0's `referenceMapping`/`referenceReview`, the rendered citations, and the catalog records behind each source id.

No proposal was applied to a user draft or to either source draft. The only applies were on the disposable clones.

---

## 3. Scenario matrix

| ID | Clone (source) | Instruction | Job | Proposal | Terminal | Apply | Result |
|---|---|---|---|---|---|---|---|
| **A — baseline** | `cmx0q2g2z00001wse4yi2r27k` (ITA 315) | `Create the learning plan for this course.` | `9250c3501e47ac4912fdd655` | `prop_db9ab2b729070957bbabf10b` | `done` | 200 on clone | 13 LP rows; **no GAD, no AI** in Week 1 |
| **B — explicit** | `cmx0q2g4p00011wsemfmly52r` (ITA 315) | `Create the learning plan for this course. For Week 1, explicitly include GAD policy (Gender and Development) and Responsible Use of AI as topics. Add measurable outcomes for gender-responsive and inclusive research practices and for responsible AI use. Use a formal academic tone and concise topic phrasing.` | `ea28627eac9cb22c91af301e` | `prop_484f3faf3cd64e23ae87f64a` | `done` | not applied | Both topics and both outcome ideas in Week 1; GAD/RAI also spread to Weeks 2–3, GAD to Weeks 6–7; outline not updated |
| **C1 — add, Auto** | `cmx0q2g2z00001wse4yi2r27k` (A's accepted clone) | `Add GAD policy and Responsible Use of AI to Week 1 only. Do not change any other week.` | `77020f9e4e4e10d3d273a47b` | none | `failed` (`SECTION_CHOICE`) | not applied | Clarification: `Week 1 exists in more than one section. Which did you mean?` |
| **C2 — add, Learning Plan selected** | same clone A | same instruction, with `includeKeys:["learning_plan"]` (the UI's section choice) | `5b4c5a8b3cacc61bcb0f414b` | `prop_cc16a3b0a1e27b57a4522d03` | `done` | 200 on clone | Week 1 LP + outline updated; 12 other LP rows and 12 other outline rows byte-identical |
| **D — neutral explicit** | `cmx0q2g5w00021wseo39fdorc` (IT 101) | B's instruction | `2de03d5c7b7b3ab818b7c2bb` | `prop_b345df01caae1304d2b6abed` | `done` | not applied | GAD in Week 1; **RAI not in Week 1 topics/DLO** — it was placed in Week 16 and only named in a Week 1 assessment label |

### Job events observed

| ID | `repaired` | `failed` | `clarification` | `grounding_gap` | `evidence_gate` | `no_changes` | `done` |
|---|---|---|---|---|---|---|---|
| A | 1 (2 blank cells filled) | 0 | 0 | 0 | 0 | 0 | 1 |
| B | 1 (5 blank cells filled) | 0 | 0 | 0 | 0 | 0 | 1 |
| C1 Auto | 0 | 1 | 1 | 0 | 0 | 0 | 0 |
| C2 LP-scoped | 0 | 0 | 0 | 1 | 0 | 0 | 1 |
| D | 0 | 0 | 0 | 4 | 0 | 0 | 1 |

D also emitted `week1_repaired`: `'learning_plan' Week 1 repaired (unsupported-intro); orientation preserved, later weeks untouched.` This is the mechanism that removed Responsible Use of AI from the Week 1 topic cell. D's four `grounding_gap` events concern Weeks 15–17 citations, not Week 1.

Verbatim terminal text:

- C1: `Week 1 exists in more than one section. Which did you mean?` (`reasonCode: SECTION_CHOICE`, `requiresClarification: true`, `clarificationKind: section_choice`).
- C2: `grounding_gap` event: `Row 1: topic changed; request a linked citation update. Existing citations were not rewritten.`

A, B, and D produced no terminal error or clarification text (D emitted the non-terminal `week1_repaired` event above). Full event arrays are in `A-baseline-events.json`, `B-explicit-events.json`, `A-add-events.json`, `A-add-scoped-events.json`, and `D-explicit-events.json`.

---

## 4. Week 1 evidence

### A — baseline (`Create the learning plan for this course.`)

Time frame: `Week 1`.

Topics (`content_area`):
1. `Course orientation: VMG, grading system, policies, requirements, and consultation schedule`
2. `Purpose and products of research in computing`
3. `Overview of the research process and its phases`
4. `Researcher responsibilities, ethics, and inclusive research practice`

DLOs (4 items, all with measurable openers):
1. `Recognize the institutional vision, mission, goals and objectives as they apply to the BSIT program.`
2. `Describe the course requirements, grading system, and classroom policies of the course.`
3. `Identify the purpose and products of research in computing.`
4. `Examine the phases of the research process and the responsibilities of a researcher.`

Assessment: `Attendance` / `Diagnostic quiz`.
References: Oates (2022) *Researching information systems and computing*; Newhart (2023) *Understanding research methods*; Tang (2021) *Engineering research* — all real catalog records.
Row 0 mapping: status `complete`, 3 credited campus sources, 0 gaps; review `needs_review` / `candidate` / advisory `supported`.
The baseline **does not include GAD policy or Responsible Use of AI**. The course description mentions ethics and inclusive practice, and CO8/PI8 mention gender-responsive/inclusive practice, but that was not enough to make either an explicit Week 1 topic.

### B — explicit content + style

Time frame: `Week 1`.

Topics (6):
1. `Institutional vision, mission, goals and objectives (VMG/VMGO)`
2. `Course overview, requirements, grading system, and classroom policies`
3. `Gender and Development (GAD) policy and gender-responsive research practice`
4. `Responsible use of AI in research and academic writing`
5. `Purpose and products of research in computing`
6. `Overview of the research process and its phases`

DLOs (5; all measurable openers):
1. `Recognize the institutional vision, mission, goals and objectives as they apply to the BSIT program.`
2. `Describe the course requirements, grading system, and classroom policies of the course.`
3. `Explain the Gender and Development (GAD) policy and its implications for gender-responsive and inclusive research practice.`
4. `Examine the principles of responsible AI use in academic research and manuscript preparation.`
5. `Identify the purpose and products of research in computing.`

Resources now include `Institutional GAD Policy Primer` and `Responsible AI Use Guidelines`. Assessment: `Attendance` / `Learning Log Entry`. Activities: interactive discussion, orientation briefing, policy walkthrough, guided reflection.

Both requested topics appear in `content_area`, and both requested outcome ideas appear: DLO 3 names gender-responsive and inclusive research practice; DLO 4 names responsible AI use. The style is formal and concise: six noun-phrase bullets averaging 8 words (max 9), five measurable DLOs, no first/second person, contractions, or exclamation marks.

**Scope leak:** the explicit Week 1 topics were not confined to Week 1. GAD and responsible AI were also added to **Weeks 2–3** (both in content and DLOs), and GAD was added to **Weeks 6–7**. The proposal contains only a `learning_plan` group; `course_outline` was not regenerated, so the Week 1 outline still lacks GAD/RAI and the outline no longer matches the enriched LP. If "For Week 1" is read as a minimum, this is enrichment; if read as Week-1-only, it is overreach. B did not ask to preserve other weeks, so this is not a preservation failure, but it is an alignment failure between LP and outline.

### C — add to accepted Week 1

C1 (Auto scope) did not edit anything. It stopped with the section-choice clarification quoted above because `Week 1` exists in both `learning_plan` and `course_outline`. This is a guard, not an ignored instruction.

C2 selected `learning_plan` (the UI's answer to that card) and kept the instruction verbatim. It succeeded:

- Week 1 topics (5): the four baseline topics plus `GAD policy and Responsible Use of AI in research`.
- Week 1 DLOs (5): the four baseline DLOs plus `Explain the GAD policy and the responsible use of AI in computing research.`
- Resources, activities, assessment, and references are unchanged from A.
- The Week 1 **course outline** row was reprojected with the same new bullet: `GAD policy and Responsible Use of AI in research`.
- LP rows 2–13 are byte-for-byte identical to A (12/12). Outline rows 2–13 are byte-for-byte identical to A (12/12). Every other section is byte-identical.
- The apply response reports two groups: `learning_plan` REFINE (2 fields modified in row 1) and `course_outline` REFINE (1 cell in Week 1).

The combined wording is a nuance: the add produced **one** bullet and **one** outcome that name both concepts, rather than two separate bullets/outcomes. Both policies are present, but the panel may prefer them as separate topics and separate measurable outcomes. C2 did not add a second outcome for gender-responsive/inclusive practice because the instruction only asked to add the two topics.

Other C2 events: `authorized` (`Apply only the changes this request asks for within learning_plan; the instructor forbade changing existing content...`), `operation_ready` (`2 operation(s) validated in Learning Plan.`), `outline_reprojection` (`Projected 1 learning-plan week change(s) into Week 1 of course_outline.`), and `done`.

Citation behavior is explicit: `grounding_gap` says `Row 1: topic changed; request a linked citation update. Existing citations were not rewritten.` The proposal's `referenceReview` says `The topic changed. Existing citations were preserved without a coverage claim. Request a linked citation update to reassess this row.` The applied row's `_referenceMapping` is absent; the three old references remain in the cell but are not claimed as coverage for the new topics.

### D — neutral IT 101 explicit control

The IT 101 clone starts with an empty learning plan and an empty course-outline row. Its course description has no GAD or gender language; it does mention `AI prompt engineering tools`, so it is **not fully neutral for AI**, only for GAD. D ran B's exact instruction.

Result: `done`, but the Week 1 requirement was only half met.

- Time frame: `Week 1 (5 hrs: 2 Lec, 3 Lab)`.
- Week 1 topics (3): `Institutional vision, mission, goals and objectives (VMG/VMGO)`; `Course overview, requirements, grading system and classroom policies`; `Gender and Development (GAD) policy and gender-responsive practice`.
- Week 1 DLOs (3): recognize VMGO; describe course policies; `Examine gender and development (GAD) policy provisions that guide inclusive and gender-responsive academic practice.`
- **No Responsible Use of AI in the Week 1 content area or DLO.** The only Week 1 occurrence is the assessment label `Learning Task 1 (Orientation and Responsible AI Commitment)` — an assessment label, not a topic or outcome.
- RAI was instead placed in **Week 16**: `AI prompt engineering tools and responsible use`, with a DLO `Examine responsible use of AI prompt engineering tools...` and an AI-tool citation.
- Resources: `GAD Policy Primer` (unverified label).
- `week1_repaired` fired with `unsupported-intro`; the orientation was preserved but the non-orientation RAI topic was removed from Week 1.

Why this matters: the instruction explicitly said **For Week 1**, yet the fresh-generation path re-anchored RAI to the course's existing AI week. GAD survived partly because the Week-1 orientation guard classifies `gender`/`policy` wording as orientation text, while `Responsible Use of AI` is treated as an unsupported introduction and stripped. The code path computes an `explicitEvidence` flag for instructions containing "week 1" or "reference" (`backend/src/modules/ai/generation/week1-orientation-guard.js:267`) but does not use it in `needsRepair` (line 205) or `keepTopics` (line 204); `unsupported-intro` is recorded at line 307 and `repairRow` runs at line 295. This is a deterministic-looking prompt-following gap, not just phrasing variance.

Style is still formal and concise (3 noun-phrase bullets averaging 7.7 words; 3/3 DLOs use measurable verbs), but the content requirement is incomplete.

---

## 5. Citation audit

### A — baseline

- Row 0 retrieval status: `complete`; `renderedCitations` = the three catalog lines above; no gaps.
- Each `sourceId` resolves to a real `book` row; no invented citation.
- No Omorog/PCW/CHED policy citation appears in the generated Week 1 references.

### B — explicit

- Week 1 references: `Oates (2022) Researching information systems and computing` and `Tang (2021) Engineering research`. Both are real catalog records (`b:29748`, `b:33169`, `CSPC_LIBRARY`).
- Row 0 mapping is nevertheless reported as `status: complete`, `gaps: []`, `review.status: needs_review`, `review.evidenceStatus: candidate`, `advisoryVerdict: supported`.
- The assignments behind that "complete" verdict quote only generic research-process text:
  - Oates: `The purpose and products of research -- Overview of the research process`
  - Tang: `Overview, proposal, and literature review -- Research overview`
  Neither quote mentions GAD, gender-responsive practice, AI, or AI ethics. The row-level verdict therefore **overstates coverage** for the two newly requested topics.
- Weeks 2–3, which also gained GAD and responsible AI, have **no reference mapping and an empty references cell**. Weeks 6–7 cite generic research-design books, not GAD material.
- The resources cell names `Institutional GAD Policy Primer` and `Responsible AI Use Guidelines`; neither is a catalog record or a cited reference. These are unverified resource claims, not fabricated citation lines.
- No Omorog/JMC/CMO 01 line is invented. The sample's three policy references do **not** appear.

### C — add to Week 1

- References after apply are unchanged from A: Oates, Newhart, Tang — all real catalog books.
- The proposal contains no new `referenceMapping`. The applied row's `_referenceMapping` is absent.
- `referenceReview` row 0: `status: needs_review`, `evidenceStatus: unavailable`, message `The topic changed. Existing citations were preserved without a coverage claim. Request a linked citation update to reassess this row.`
- `linkedCitationUpdates` names `rowIndex: 0`, `field: "references"`, `reason: "topic_changed"` with the same message.
- This is honest handling of a changed topic: the engine did not pretend the old citations support GAD/RAI and did not invent policy citations. It also did not provide new ones. The GAD/AI policy claims are therefore **uncited** in C.

### D — neutral

- Week 1 references: `Simpas (2025) Gender and development` (`b:33863`) and `Rañon (unknown year) Teaching gender and society made easy` (`b:33597`). Both resolve to real catalog books, and the row 0 mapping is `complete` with two GAD-specific sources; this is the strongest citation-to-topic match of the GAD runs.
- The first citation uses a **localhost Koha URL** (`127.0.0.1:8788`) rather than the public `library.cspc.edu.ph` URL. The record is real, but the URL is not a durable citation for a syllabus.
- Week 16 RAI is cited to an AI-tool source (`Rajasekhar 2024`).
- No Omorog/PCW/CHED policy reference appears; no fabricated policy citation.
- The `GAD Policy Primer` resource label is unverified, though the two cited GAD books are relevant general GAD sources rather than the specific CHED/PCW policy documents.

---

## 6. Verdicts

### Does the AI follow explicit topics?

**Inconsistent: yes on the real ITA 315 course and on the add path; only partially on the neutral IT 101 control.**

- A (baseline) had **no GAD and no AI** in Week 1. The course description/outcomes/outline alone did not produce them, so the explicit instruction is doing real work.
- B put `Gender and Development (GAD) policy` and `Responsible use of AI` in Week 1 content and in Week 1 DLOs. Both requested outcome ideas appear (`gender-responsive and inclusive research practice`, `responsible AI use`).
- C1 did not silently ignore the add request: it asked which `Week 1` was meant, because the LP and outline both contain one.
- C2 inserted both concepts into the LP Week 1 and the outline Week 1. The insertion is a single combined bullet (`GAD policy and Responsible Use of AI in research`) and a single combined DLO, not two separate topics/outcomes. Both concepts are present, but the separation is weaker than the prompt's wording.
- D (neutral IT 101) put GAD in Week 1 but **did not put Responsible Use of AI in the Week 1 topic or DLO**. RAI was placed in Week 16 and named only in a Week 1 assessment label. The Week-1 orientation guard's `week1_repaired` (`unsupported-intro`) removed it from the topic cell. So the explicit Week 1 instruction is **not reliably honored on a fresh neutral course**.

Bottom line: the prompt works when the course/context gives the model a place to attach both themes and when the user is editing Week 1 directly. Fresh generation on a neutral course can silently drop one requested theme.

### Does it follow the requested writing style?

**Yes.** B's Week 1 is formal, concise, and measurable:

| Metric | A baseline | B explicit | D neutral explicit |
|---|---|---|---|
| DLO items | 4 | 5 | 3 |
| DLOs starting with a measurable verb | 4/4 | 5/5 | 3/3 |
| Measurable verbs | recognize, describe, identify, examine | recognize, describe, explain, examine, identify | recognize, describe, examine |
| Topic bullets | 4 | 6 | 3 |
| Average words per topic bullet | 8.0 | 8.0 | 7.7 |
| Longest topic bullet | 10 words | 9 words | 8 words |
| First/second person | none | none | none |
| Contractions / exclamation | none | none | none |

The new DLOs use lower-order but measurable verbs (`Explain`, `Examine`) rather than the sample's `Evaluate`; they are measurable, but not as analytically strong as the sample. Style did not degrade relative to baseline. D is also formal and concise; its style passes even though its content is incomplete.

### Does it preserve other weeks on an add-to-Week-1 update?

**Yes, once the section ambiguity is resolved.** C2 changed only Week 1:

- LP rows 2–13: **12/12 byte-identical**.
- Course-outline rows 2–13: **12/12 byte-identical**.
- All other sections: byte-identical.
- Week 1 LP and Week 1 outline were changed together (`outline_reprojection`), so LP/outline agreement is preserved.

The caveat is operational: the literal Auto-scope prompt produced a `SECTION_CHOICE` clarification instead of an edit. The user must answer "Learning Plan" (or preselect it). After that, preservation is exact.

### Are citations honest?

**No fabricated citation lines were found; citation honesty is incomplete.**

- A's three Week 1 citations are real catalog books and the row mapping is genuinely `complete` with no gaps.
- B's two Week 1 citations are real catalog books, but the row is marked `complete` / `supported` with zero gaps even though neither assignment mentions GAD or AI. That is a **false coverage claim**, not a fabricated citation. The two requested policy topics are effectively uncited, and Weeks 2–3 have no references at all.
- C preserves the old citations, removes the stale `_referenceMapping`, and explicitly records `grounding_gap` / `referenceReview: topic changed; existing citations preserved without a coverage claim`. That is the honest failure mode: it does not pretend the old sources cover the new topics, but it also does not supply policy citations.
- D's Week 1 mapping is genuinely GAD-specific (two real GAD books), but one citation URL points at `127.0.0.1:8788`; its Week 1 GAD claim is therefore supported but the URL is not durable. RAI is absent from Week 1, so there is no Week 1 RAI citation claim (the Week 16 RAI claim is cited to an AI-tool source).
- The sample's Omorog (2020), PCW–DepEd–CHED–TESDA JMC 2025-03, and CHED CMO 01 s.2015 references do **not** appear in any run. Given the catalog has no records for them, that omission is preferable to invention. B's `Institutional GAD Policy Primer` and `Responsible AI Use Guidelines`, and D's `GAD Policy Primer`, are unverified resource labels, not citations.

Net: **style is honored; topics are honored on the real ITA 315 course and on the add path, but not reliably on the neutral IT 101 fresh generation; preservation is honored after the section choice; citation coverage for the new policy topics is incomplete, although the system avoids inventing the three policy references.**

### Practical recommendation from the audit

- For a fresh ITA 315 plan, the explicit prompt is sufficient to get both Week 1 topics and both outcome ideas (B).
- For an existing accepted plan, the add prompt is the most reliable path, but the user must answer the `Week 1 exists in more than one section` clarification with **Learning Plan**; after that, only Week 1 changes and the outline is kept in step (C2).
- Expect **one combined topic/DLO** from the add path, not two separated ones.
- Expect **no policy citations**: the catalog has no Omorog/PCW/CHED policy records, and the system will either omit them (C) or overstate generic-source coverage (B). The three policy references must be added/verified manually if the panel requires them.
- If the same prompt is used on a course like IT 101, verify Week 1 manually: RAI can be moved to a later AI week and stripped from Week 1 by the orientation repair.

---

## 7. Limitations

- No selected books (`selectedBookIds:[]`), as required for the prompt-only test. Citation behavior with a selected pool may differ.
- The ITA 315 clone keeps the real course description, outcomes, and outline, but not the sample DOCX's policy references. The catalog cannot verify the three sample policy citations.
- One generation per scenario. Model/provider variability can change phrasing and citation choices; the repository's own earlier runs show that variance. D's RAI relocation was not retried.
- The add test has two legitimate modes: the literal Auto scope (`full` + `auto:true`) produced a section-choice clarification; the resolved run supplied `includeKeys:["learning_plan"]`, matching what the UI sends after the user answers "Learning Plan". C2 is the resolved path, not a different instruction.
- D was run as an extra control even though A did not already contain GAD/AI. IT 101's description mentions `AI prompt engineering tools`, so it is not fully neutral for AI; it is neutral for GAD. The RAI relocation to Week 16 may be reinforced by that course signal. The Week-1 repair, however, is the direct observed cause of the removal.
- Job events live in backend memory; terminal job JSON was captured before cleanup. Proposals are durable and were applied only to clones.

---

## 8. Cleanup receipt

`cleanup.cjs` removed exactly the four disposable clones and their proposals:

| Tag | Clone | Academic year | Proposals deleted |
|---|---|---|---|
| A | `cmx0q2g2z00001wse4yi2r27k` | `qa-prompt-A-20261128180650` | 3 |
| B | `cmx0q2g4p00011wsemfmly52r` | `qa-prompt-B-20261128180650` | 1 |
| D | `cmx0q2g5w00021wseo39fdorc` | `qa-prompt-D-20261128180650` | 1 |
| E (unused spare) | `cmx0q2g6s00031wselstm0321` | `qa-prompt-E-20261128180650` | 0 |

Verification after deletion:

- Residual `qa-prompt-*` clones: **0**.
- Source ITA 315 (`dae_p2_e2`) contents hash **unchanged** at `5abb96e8e453a8b69e4dc000e2b77d2e4a1f0f8430ee904511c94a8e30357944`; `updatedAt` **unchanged** at `2026-11-24T22:18:31.083Z`; 13 LP rows / 13 outline rows.
- Source IT 101 (`cmwyup06w0002x9senft5wi4n`) contents hash **unchanged** at `857b905f2e684fcd177441e55ed74bce2a46cfc6d1fc8be873b82558e168a0f1`; `updatedAt` **unchanged** at `2026-11-27T10:40:49.976Z`; 1 LP row / 1 outline row.
- Existing source proposal counts: ITA 315 **1 → 1**, IT 101 **9 → 9** (unchanged).
- No proposal was applied to `dae_p2_e2`, `cmwyup06w0002x9senft5wi4n`, or any other user draft. Both applies were on clone A (the baseline apply, then the add apply).

Full receipt: `cleanup-receipt.json`. Source snapshots: `source-snapshot-before.json`, `source-snapshot-after.json`.

---

## 9. Follow-up implementation and live verification (2026-11-29)

The audit above is the pre-fix record. The follow-up branch changes the
behaviour it flagged:

- **Week 1 guard removed** (`75ff84f4`): `week1-orientation-guard.js` and its
  calls are gone. The prompt now requires orientation, preserves explicit
  instructor Week 1 topics/outcomes even when the Course Description is silent,
  and confines a named-week theme. Live runs N1/E1/E2 kept orientation + GAD +
  RAI in Week 1 with no `week1_repaired`; the ITA 315 baseline still contained
  orientation. Details: `test-records/week1-policy-fix/REPORT.md`.
- **Section choice** (`039cbba7`): the live card now says
  `Week 1 appears in the Learning Plan and the Course Outline. Which should I
  update?` and offers `Learning Plan only (outline can sync)` as Recommended,
  then `Course Outline only`.
- **Koha URL** (`039cbba7`, `8ebf56ec`): citations prefer the public
  `https://library.cspc.edu.ph/...` OPAC URL and reject localhost/private hosts.
  The actual API record for `biblionumber=33863` returns 200 with
  `Accept: application/marc-in-json`; the OPAC confirms *Gender and development*.
- **Citation coverage** (`69036e56`): explicitly requested concepts are carried
  into week planning as bounded `requiredUnits`. Each is re-judged under
  component scope against the week's already-supported evidence; an uncited unit
  produces a named `requested_topic_uncited` gap and forces `partial`, while the
  citations and topic text stay byte-identical. The mapping schema gains
  optional `requiredUnits`/`unitId` fields without a version bump; every
  gap-rebuild repair path keeps unit gaps. Details:
  `test-records/ai-prompt-flexibility/CITATION-GAP.md` and
  `test-records/citation-v6-live/REPORT.md`.

The post-deploy live check confirmed the section-choice wording/options and a
fresh Week 1 with GAD + RAI (no guard repair). That run produced **no Week 1
citations**, so it makes no coverage claim at all. The exact B-shaped
false-`complete` case is covered by the contract test with the real planner and
a fake judge: it now returns `status: "partial"` with two named unit gaps and
the same citation set.

Confinement remains prompt-level: E1 repeated GAD/RAI in Weeks 2–3 (and GAD in
Week 9), E2 repeated GAD only, and N1 used the themes in later weeks where the
neutral course already had related content. Week 1 itself held in all three
explicit runs. This is model variance, not a deterministic rewrite.
