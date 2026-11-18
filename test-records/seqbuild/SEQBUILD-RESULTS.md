# §53 — Sequential paisa-isa build: multiple orderings, applied between steps

Run 2026-11-18T20:43:00.351Z · DB `syllabus_catalog_prod_clone_20261103` (verified) · worktree HEAD `c6483381` (main `0a11be42`) · backend :5000 / frontend :3000.

Four test drafts only. Applies authorized at the listed steps. Canonical matrix below; labeled rephrased retries are supplementary (separate section).

## Canonical matrix (steps × sections)

Legend: **CHG** = section hash changed on that step (only its own step may change); `·` = unchanged. column = section hash after step's apply.

### Track A — IT101 near-empty - Learning Plan first (`cmweqphg30001u9seyysrzc3i`) — PASS

| Step | Target / instruction | LP | CO | CAM | SAR | Outline | Terminal | Apply | UpdatedAt bump |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `learning_plan` — Draft the Learning Plan for an introduction to computing course with weekly topics and outcomes. | **CHG** | · | · | · | · | proposal | 200 | yes |
| 2 | `course_outcomes` — Generate the Course Outcomes aligned with the learning plan. | · | **CHG** | · | · | · | proposal | 200 | yes |
| 3 | `course_assessment_measures` — Generate the Course Assessment Measures with a scoring rubric aligned to the course outcomes. | · | · | **CHG** | · | · | proposal | 200 | yes |
| 4 | `suggested_additional_references` — Suggest books for this course as additional references. | · | · | · | **CHG** | · | proposal | 200 | yes |

Final changed vs baseline: learning_plan, course_outcomes, course_assessment_measures, suggested_additional_references · M2 event: 4/4 · pending after generate: 1/1/1/1 · final pending: none

### Track B — BSCS - Course Outcomes first (`cmwkp160n0008qwse55hqkmna`) — DEFECTS

| Step | Target / instruction | LP | CO | CAM | SAR | Outline | Terminal | Apply | UpdatedAt bump |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `course_outcomes` — Generate measurable course outcomes for this introduction to computing course. | · | **CHG** | · | · | · | proposal | 200 | yes |
| 2 | `learning_plan` — Build the 15-week learning plan aligned to those course outcomes. | · | · | · | · | · | clarification | - | - |
| 3 | `suggested_additional_references` — Suggest supporting books. | · | · | · | **CHG** | · | proposal | 200 | yes |
| 4 | `course_assessment_measures` — Create the assessment rubric consistent with the plan. | · | · | · | · | · | refusal | - | - |

Final changed vs baseline: course_outcomes, suggested_additional_references · M2 event: 4/4 · pending after generate: 2/1/2/1 · final pending: prop_72e7e6bba22a45f4c86d0494

- DEFECT: step 2 [learning_plan]: step did not reach APPLY-able proposal (terminal=clarification)
- DEFECT: step 4 [course_assessment_measures]: step did not reach APPLY-able proposal (terminal=refusal)

### Track C — BLIS - references first (reverse) (`cmwkp1n7r000aqwsex95gwfzr`) — DEFECTS

| Step | Target / instruction | LP | CO | CAM | SAR | Outline | Terminal | Apply | UpdatedAt bump |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `suggested_additional_references` — Suggest library-science books as additional references. | · | · | · | **CHG** | · | proposal | 200 | yes |
| 2 | `learning_plan` — Draft the learning plan referencing those books. | · | · | · | · | · | clarification | - | - |
| 3 | `course_assessment_measures` — Create a rubric for indexing and abstracting skills. | · | · | **CHG** | · | · | proposal | 200 | yes |

Final changed vs baseline: course_assessment_measures, suggested_additional_references · M2 event: 3/3 · pending after generate: 1/0/1 · final pending: none

- DEFECT: step 2 [learning_plan]: step did not reach APPLY-able proposal (terminal=clarification)

### Track D — ITA315 - regenerate-back (LP -> CO -> LP) (`cmwh9364l0000emsevbuas6vs`) — DEFECTS

| Step | Target / instruction | LP | CO | CAM | SAR | Outline | Terminal | Apply | UpdatedAt bump |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `learning_plan` — Rewrite the Week 5 learning plan entry with clearer outcomes. | **CHG** | · | · | · | · | proposal | 200 | yes |
| 2 | `course_outcomes` — Sharpen the course outcomes wording. | · | **CHG** | · | · | · | proposal | 200 | yes |
| 3 | `learning_plan` — Re-polish the Week 5 entry. | · | · | · | · | · | clarification | - | - |

Final changed vs baseline: learning_plan, course_outcomes · M2 event: 3/3 · pending after generate: 4/4/3 · final pending: prop_ac9e2bfdc2e8a5bef3879a4f, prop_8880eaa4ae42f035530aae02, prop_a056d3b10e98550d4d05a1b3

- DEFECT: step 3 [learning_plan]: step did not reach APPLY-able proposal (terminal=clarification)

## Canonical verdicts

| Track | Ordering | Steps applied | Verdict | Defects |
|---|---|---|---|---|
| A | IT101 near-empty - Learning Plan first | 4/4 | PASS | 0 |
| B | BSCS - Course Outcomes first | 2/4 | DEFECTS | 2 |
| C | BLIS - references first (reverse) | 2/3 | DEFECTS | 1 |
| D | ITA315 - regenerate-back (LP -> CO -> LP) | 2/3 | DEFECTS | 1 |

## Labeled rephrased retries (supplementary, NOT in canonical matrix)

| Retry | Instruction (verbatim) | Terminal | Apply | Changed sections | Verdict |
|---|---|---|---|---|---|
| B step 2 [`learning_plan`] | Draft the Learning Plan with weekly topics and measurable outcomes aligned to the Course Outcomes. | proposal | 200 | learning_plan | PASS |
| B step 4 [`course_assessment_measures`] | Revise the existing Course Assessment Measures by editing individual rubric rows only, keeping the list structure intact, so the scoring rubric is consistent with the learning plan. | proposal | 200 | course_assessment_measures | PASS |
| C step 2 [`learning_plan`] | Draft the Learning Plan for an Indexing and Abstracting course with weekly topics and outcomes. | proposal | 200 | learning_plan | PASS |
| D step 3 [`learning_plan`] | Rewrite the Week 5 row of the learning plan with clearer, measurable outcomes. | proposal | 200 | learning_plan | PASS |

- C2 attempt 1 (catalogue-search phrasing) failed: `The request produced no reviewable changes. Nothing was saved.` — events: `Row 5: review scope is unknown. Specify earlier weeks before inheriting readings. | Bibliography constraints need review: campus_minimum_unmet_or_unresolved, recent_minimum_unmet_or_unresolved. No unrelated sources were added to fill a quota. | Tried 2 retained and 2 post-block shared candidate/component pair(s); 0 and 0 component(s) supported respectively. Shared block searches: 0. Attempts may reuse a decision or remain unassessed when the budget ends. | The request produced no reviewable changes. Nothing was saved.`
- C2 attempt 2 (named the other section) failed: `The request targets suggested_additional_references, but the current selection is learning_plan. Select the requested section or widen the selection.`

## J4 §51 formatting on applied drafts

| Track | Books heading (expect 1) | Books <ul>/<li> | canonical disc list | N/A cells | Rubric tables | text-align:center | header cells centered | numeric cells centered | note |
|---|---|---|---|---|---|---|---|---|---|
| A | 1 | 1/12 | true | 0 | 0 | 24 | 24/24 | 16/16 | generated rubric has <thead>/<tbody> but NO <table> wrapper |
| B | 1 | 2/6 | true | 0 | 0 | 0 | 0/0 | 0/0 | list-shaped rubric (no table guarantee applies) |
| C | 1 | 1/8 | true | 0 | 0 | 0 | 0/0 | 0/0 | list-shaped rubric (no table guarantee applies) |
| D | 1 | 4/17 | true | 0 | 4 | 33 | 8/8 | 20/20 | table-shaped rubric (baseline) |

## J5 coherence excerpts (soft, describe don't score)

### Track A
- `learning_plan`: [{"_rowId":"b85fa022-ad15-416d-bff1-cec7949be8ff","_sdgIds":"[\"SDG4\",\"SDG9\"]","references":"","time_frame":"Week 1","_sdgMapping":"{\"version\":1,\"status\":\"mapped\",\"content\":\" Course Orientation and Overview of the Computing Industry Grading system,
- `course_outcomes`: [{"course_outcome":" CO1: Explain the structure and functions of computer systems and hardware architecture. ","course_indicator":" CI1: Describes input, processing, storage, and output components and the functions of the CPU, memory, and storage devices in a 
- `course_assessment_measures`: " MIDTERM PROJECT RUBRIC: Productivity Tools for Organizational Tasks Criteria Rating 20 15 10 5 Organizational Task Analysis Identifies all organizational tasks in the business scenario and states the computing support required for each task. Identifies most 
- `suggested_additional_references`: " Books \n Mr. Dumpa Sreepal et al. 2026. Operating Systems: Concepts and Design. Zenodo (CERN European Organization for Nuclear Research). https://doi.org/10.5281/zenodo.21862761. S.V. Divya et al. 2024. Introduction To Operating Systems. http://dx.doi.org/10

### Track B
- `learning_plan`: [{"_rowId":"242e89c6-1d44-45ab-bac8-e98aa02e5da1","_sdgIds":"[\"SDG4\",\"SDG9\",\"SDG10\"]","references":"","time_frame":" Week 1 (3 hrs: 3 Lec, 0 Lab) ","_sdgMapping":"{\"version\":1,\"status\":\"mapped\",\"content\":\" Course Orientation and the Computing Di
- `course_outcomes`: [{"course_outcome":" CO1: Explain the computing discipline, its historical evolution, professional roles, and ACM curricular recommendations using fundamental computing concepts. ","course_indicator":" CI1: Traces major computing milestones, distinguishes comp
- `course_assessment_measures`: " Direct Assessment Measures: \n FP Web E-Portfolio Rubric: Standardized rubric evaluating web structure, CSS styling quality, responsive navigation, accessibility compliance, artifact completeness, and live defense performance, applied to the Web-Based E-Port
- `suggested_additional_references`: " Books \n Martin Campbell-Kelly, William F. Aspray , Jeffrey R. Yost, Honghong Tinn , and Gerardo Con Díaz. 2023. Computer: A History of the Information Machine Yale N. Patt. 2020. Introduction to computing systems . McGraw Hill Educations. https://library.cs

### Track C
- `learning_plan`: [{"_rowId":"9c9c5191-146d-4606-b8a0-df2d25ce797e","_sdgIds":"[\"SDG4\"]","references":"","time_frame":" Week 1 (3 contact hours) ","_sdgMapping":"{\"version\":1,\"status\":\"mapped\",\"content\":\" Course Orientation and Overview of Indexing and Abstracting VM
- `course_outcomes`: [{"course_outcome":" CO1: Apply the standard format in indexing and abstracting using productivity tools ","course_indicator":" Utilizes digital tools to construct properly formatted book, journal, and electronic index entries "},{"course_outcome":" CO2: Recog
- `course_assessment_measures`: " Direct Measures: Rubric-assessed Laboratory Projects (Abstract Compendium and Thematic Indexes with Thesaurus Mapping), Written Major Examinations, and graded laboratory activities. Indirect Measures : Self-evaluation on search efficiency and consultation lo
- `suggested_additional_references`: " Books \n Juan C. Buenrostro. 2018. Abstracting and indexing made easy . Great Books Trading, Quezon Cit Elijah John F. Dar Juan. 2024 Lecture Notes. Embarking on a Journey through Library and Information Science (Lecture Series). Camarines Sur Polytechnic Co

### Track D
- `learning_plan`: [{"_rowId":"5e6fd40d-43f5-4373-bd8b-ec6013e26231","_sdgIds":"[\"SDG4\"]","references":" Omorog , C. D. (2020). Thesis and capstone project guidebook for the computing programs . Camarines Sur Polytechnic Colleges. Philippine Commission on Women. 2025. PCW-DepE
- `course_outcomes`: [{"course_outcome":" CO1. Explain the fundamental concepts, principles, processes, and ethical standards that govern research in computing. ","course_indicator":" C I 1 : Explain the concepts, principles, research process, and ethical standards of computing re
- `course_assessment_measures`: " GRADING RUBRIC FOR THE MIDERM PROJECT \n \n CRITERIA RATING \n 5 4 3 2 1 \n Topic Selection & Literature Depth Topic is perfectly aligned with BSIT tracks; includes ≥ 10 high-quality, peer-reviewed journal papers showing deep domain knowledge. Topic is align
- `suggested_additional_references`: " Books \n Leedy, P. D., & Ormrod, J. E. (2021). Practical research: Planning and design (12th ed.). Pearson. Hair, J. F., Black, W. C., Babin, B. J., & Anderson, R. E. (2019). Multivariate data analysis (8th ed.). Cengage Learning. Sekaran, U., & Bougie, R. (

