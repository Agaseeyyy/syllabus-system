# 25 · F4-BSCS-MULTI (rerun)

**Verdict: PASS (done) — two-section regeneration, the strongest rerun.**

- Mode: `segment` · includeKeys `[learning_plan, course_outcomes]` · instruction verbatim: "Generate the Learning Plan and Course Outcomes sections."
- No selected books · exclusive: false
- Submit `202` → `done` in 54.615s (first event 3.114s) · 5 events · proposal `prop_9d4504e6cd813adc36a9d7ce` (PROPOSED) · 2 groups: `REGENERATE:course_outcomes` (5 items), `REGENERATE:learning_plan` (19 rows)
- M2 model event: "Model: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat)"

## Key evidence

Course outcomes sample: "CO1: Explain the computing discipline, its historical evolution, professional roles, and ACM curricular recommendations as a foundation for computing practice." · indicator "CI1: Describes computing history milestones, professional role classifications, and ACM recommendations in written and oral responses." — subject-appropriate for CCCS 101.

Learning Plan: 19 rows, Weeks 1-19; field fill `content_area 19/19`, `desired_learning_outcomes 19/19`, `teaching_learning_activities 19/19`, `assessment_tasks 19/19`, `resources_materials 19/19`, `time_frame 19/19`, `references 15/19`. The 4 empty reference rows are Week 1 (orientation/VMGO), Week 13 (algorithms visualization), Week 17 (project refinement) and Week 19 (`CARE WEEK`). Week 19's blank is correct (D1 placeholder normalization). Reference formatting follows `Authors. Year. Title. Publisher. URL.` with Koha links (e.g. `biblionumber=28069`) and DOI links.

## Rubric

| Criterion | Result |
|---|---|
| Subject-appropriateness | PASS (computing history → hardware → networks → algorithms → web → ethics/e-portfolio) |
| LP row completeness | PASS — 19/19 on 6 of 7 fields; 15/19 references (4 justified blanks) |
| Formatting (APA/CSPC) | PASS — canonical citation shape, Koha + DOI URLs |
| M2 model event | present |
| Clarification card on partial | n/a (no ambiguity) |
| Refusal message clean (D2/D3) | PASS — 0 leaks in human-facing strings (proposal group HTML is authored rich text, not a refusal) |
| No 500s | PASS |
| Exclusive: zero unselected cited | n/a (exclusiveBooks:false) |

## Artifacts

`payload.json` · `submit.json` · `terminal.json` · `events.json` (FULL, 5) · `proposal.json` · `result.json` · `timings.json` · `transport.json` · `quality.json`
