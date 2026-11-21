# Phase 2 run log — generation submissions (cap 12, used 12)

| # | Label | Job id | Submitted (UTC) | Mode / scope / instruction | Terminal |
|---|-------|--------|-----------------|----------------------------|----------|
| 1 | P4-a1 | 68b4b3adec9a95508f0b39a3 | 2026-11-21T04:06Z | segment refs + 2 books; "Add the two selected books … Preserve … do not add duplicates." | failed / INVALID_GENERATION (duplicate refusal) |
| 2 | P4-a2 | 239e4f0fcbfedb8caa947c9f | 2026-11-21T04:08Z | segment refs + 2 books; "Add the selected books to the Suggested Additional References section." | failed / INVALID_GENERATION (same refusal) |
| 3 | P4 | b51e1404e0141a0aa1735df8 | 2026-11-21T04:09Z | segment refs + 1 book (Fincher); "Add the selected book to the Suggested Additional References section." | done → prop_dfb86c1c7be4c80bf634c439 (1 group) |
| 4 | P5 | dc4af28ea88aa9fa3c91f102 | 2026-11-21T04:10Z | segment learning_plan + 1 book; "Add the selected book to the Week 5 references … Do not change any other week." | done → prop_3a22a237ddb5bbaab1a0e7ec (1 group, partial-fulfillment question) |
| 5 | P7 | 5d67ea409ad8959d3fba37f3 | 2026-11-21T04:14Z | segment refs + already-cited Bhardwaj; "Add the selected book to the Suggested Additional References section." | failed / ALREADY_SATISFIED |
| 6 | P8-a1 | f7dd5d5ca76e87c42407b77b | 2026-11-21T04:15Z | full/Auto; "Add a microbiology textbook to the Week 5 references." | failed / full_mode_conflict (learning_plan) |
| 7 | P8 | 055ce2007a00a4c6cda7801f | 2026-11-21T04:15Z | full/Auto; "Add content about stoichiometry and organic chemistry laboratory techniques." | failed / honest "could not map" clarification |
| 8 | P1-a1 | 349cee525b8279304985f09b | 2026-11-21T04:16Z | segment learning_plan; "Update the Week 5 topic … and its references. Do not change any other week." | failed / scope_conflict (course_outline) |
| 9 | P1 | 200113d2bc16cbac660724d5 | 2026-11-21T04:16Z | segment learning_plan; "Rewrite Week 5 in the Learning Plan to focus on Digital Logic and Boolean Algebra. Do not change any other week." | done → prop_7a5fb5c4f943d043e0ceca02 (1 group) |
| 10 | P2 | a6952ce0e07296987a1dd189 | 2026-11-21T04:17Z | segment constructive-alignment; "Improve the academic tone of the course outcomes without changing their meaning." | done → prop_32eacd22224e8ded9baa9f58 (1 group, 10 ops) — APPLIED |
| 11 | P9 | c0c5f35cc80d5aceb2fd4701 | 2026-11-21T04:20Z | segment learning_plan; "Regenerate the Suggested Additional References section." | failed / scope_conflict (suggested_additional_references) |
| 12 | P10 | 9300385c816f8dfcfa950336 | 2026-11-21T04:21Z | full/Auto; "Restyle the references in proper format." | failed / full_mode_conflict (suggested_additional_references) |

Non-submissions: P3 ANALYZED-NOT-RUN (revision requires approved repository source); P6 covered by runs 1–2 + run 5; P11/P12 static/PDF checks; P13 omitted (budget).
