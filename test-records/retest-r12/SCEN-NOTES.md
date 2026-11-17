# Live generation scenarios — working notes (branch feature/user-book-selection, HEAD 2ab45e32)

Backend :5000 (PID 543558, started 2026-11-17 04:18, log /tmp/opencode/retest-r12/backend-selrem.log).
DB syllabus_catalog_prod_clone_20261103 (guarded SELECT). Log baseline byte offset 58124.
Model event: deepseek-v4-1-flash-1017 via https://api.mistral.ai/v1 (provider openai.chat).

## Draft state (SELECT-only, GET /api/v1/syllabus/...)
updatedAt 2026-11-15T04:52:23.033Z. learning_plan = 15 rows.
Rows with citations: 0(W1),1(W2-3),3(W5-6),4(W7),6(W9),8(W11-12),9(W13),10(W14-15),11(W16),12(W17).
Weeks 5-6 = row 3, _rowId 7f4741a1-3deb-40c0-9b53-84c7c543a6d9, 2 citations:
  - Almaweri "Routing & Switching" 2026 (cmu7buefd025n7q8k2gc8hutj)
  - Jena "Cisco Packet Tracer..." 2023 (cmua6pvec021hfu8kj5qnmfaw)
suggested_additional_references = 8 lines.
Catalog: 29,870 books. NULL publishYear abundant (e.g. "Assessment in learning 1" cmvo95hvu00z3r38k9nr0muzl, CSPC_LIBRARY).
Off-topic: "2021 Lippincott pocket guide for nurses" cmvy7uxbk015ihk8kuopsdkje (CSPC_LIBRARY, 2021).
Standard 3: cmua6pvec021hfu8kj5qnmfaw (Packet Tracer 2023), cmu7buefd025n7q8k2gc8hutj (Routing&Switching 2026), cmu1j0cma018b9g8k0cl0vf4b (Cisco data center fundamentals 2023).

## Scenario results

### P4 (weak-book honesty refusal) — job 170fd594cfd7a44dfa04ee5b
status=done; transportRetries=0; sessionRefreshes=0. proposal PROPOSED, prop id in JSON.
Events: model, authorized, operation_ready ("1 operation(s) validated in Learning Plan."), grounding_gap ("Bibliography constraints need review: requested_addition_count_unmet. No unrelated sources were added to fill a quota."), citation_reuse, citation_timing, citation_plan ("1 complete, 0 partial, 0 without support, 0 uncovered ... 0 campus, 0 backup searches; 2 evidence pair(s). Assessment calls: 3/32"), partial_fulfillment ("Weeks 5-6 ... (row 4): 3 citations were requested and 2 were matched to supported evidence. The supported citations are proposed; the remaining 1 selected book is carried as a question."), clarification ("1 selected book could not be supported by the evidence review and is carried as a question on the proposal. The supported citations are proposed as normal."), done.
clarification: kind=unsupported_selection, bookIds=[cmvy7uxbk015ihk8kuopsdkje], supportedBookIds=[cmu7buefd...,cmua6pvec...], reason=requested_addition_count_unmet, titles={cmvy...:"2021 Lippincott pocket guide for nurses"}, lines=[].
Verdict: honest refusal of weak book (named + reason), no unselected additions. Matches design. NOTE anomaly: partial_fulfillment said "3 citations were requested and 2 matched" though only 1 book was selected (requestedCount=1 in citationRequest) — potential wording miscount, low severity.

### C2r (missing-year wording) — job 1611dcbf480679fe3ccd03c9
status=failed; reasonCode=CONSTRAINT_VIOLATION; transportRetries=0.
citation_selection event: "1 instructor-selected book(s) were not used: 1 without a publication year in the catalog. No selected book could be used under this request."
error (verbatim): "The selected book cannot be added under the stated restriction. The only selected catalog record is \"Assessment in learning 1\" by Ramos, Rowel S. (BookId cmvo95hvu00z3r38k9nr0muzl), whose publication year is unknown, so it cannot be verified as published since 2020. Additionally, its subject (assessment in learning) does not match the Weeks 5-6 topic (Switch Configuration, VLANs, and Trunking). No substitution or unverified citation will be planned."
Anti-pattern check: NO "published before 2019"/"published before 2020"; YES "without a publication year in the catalog".
Verdict: expected-pass (wording correct).

### C1r (restyle live re-verify) — job 21d16aeddfe6cec15008bc22
status=done, proposal PROPOSED prop_4f7a193575449f11b1e89fa5, no 422, validationErrors=[].
operation=REGENERATE, target=learning_plan, all 15 rows present.
Cell diff: ONLY row 3 references changed; no other fields changed anywhere.
  OLD: Almaweri(Routing&Switching 2026) + Jena(Packet Tracer 2023)
  NEW: Jena(Packet Tracer 2023) only — Almaweri citation DROPPED.
No unselected additions (no Shin/enterprise). metadata.citationRequest requestedCount=null countMode=null.
Backend log: "1 supported verdict(s) had a missing, trivial, or non-contained quote; downgraded to unsupported" + "1 supported verdict(s) re-anchored after one bounded re-quote".
Verdict: BUG — restyle did NOT keep same sources; one existing source (Almaweri) silently dropped. Guard held (no 422, no additions), but instruction violated.

### Full-mode + book selection — job 42dbc6cd4226132cee82d2ab
mode=full (requested), 3 books, exclusive true. status=done, proposal PROPOSED prop_cce496048696e43f6858bbaf, no capacity/campus-minimum refusal.
Events include a `repaired` event ("Replaced a non-unique text anchor with a complete-cell replacement for the weekly references."), operation_ready, grounding_gap (requested_addition_count_unmet), clarification (unsupported_selection on cmu1j0cma018b9g8k0cl0vf4b "Cisco data center fundamentals"), done.
result.mode="section" (resolved section scope) though payload mode=full — pipeline ran full path incl. repair + citation planning.
clarification SHA f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb (canonical). supported=[cmu7buefd...,cmua6pvec...], unsupported=[cmu1j0cma...]. No 422. transportRetries=0.
Verdict: expected-pass (full-mode proposal produced; third book honestly refused as unsupported).

### Filipino variant — job a2e3edd36ec996ef6fa87781
status=done, proposal PROPOSED prop_59b41e05b015f02522c9a6a0, no 422, transportRetries=0.
Events: model, authorized, repaired, operation_ready, grounding_gap absent, citation_plan (1 complete), partial_fulfillment, clarification, done.
clarification SHA f423d4d416076ce48be85819781741625a4907090e3c2c03a55b4c5be9371afb (canonical — tuple holds on non-English instruction). supported=[cmu7buefd...,cmua6pvec...], unsupported=[cmu1j0cma...].
M1 path + tuple held end-to-end on Filipino instruction. Verdict: expected-pass.

## Transport / counts
All 5 runs: transportRetries=0, sessionRefreshes=0 (cookies refreshed before each POST; no TTL expiry).
PROPOSED count: baseline 62 at start. My 4 successful runs each created one PROPOSED proposal (P4 prop_0c61920b..., C1r prop_4f7a1935..., full prop_cce49604..., fil prop_59b41e05...), all confirmed in DB with status PROPOSED. C2r failed (no proposal). Final measured PROPOSED count = 67 (baseline 62 + my 4 = 66, plus 1 concurrent proposal from the parent session/other activity — recorded as observed, not attributed).
Draft byte-identical before/after (contents 160723 bytes, updatedAt 2026-11-15T04:52:23.033Z). DB SELECT-only throughout; no applies/dismissals.
Backend log delta 10038 bytes: no errors/warnings/exceptions/new event types; only [ai/references] known diagnostics.

## NEW BUGS
BUG-1 (C1r): restyle instruction "Rewrite the citations in the Weeks 5-6 references cell in APA format, keeping the same sources." -> proposal prop_4f7a193575449f11b1e89fa5 dropped the Almaweri "Routing & Switching" 2026 citation, leaving only Jena/Packet Tracer. Expected: both sources retained, restyled. Actual: one source silently removed (reviewer downgraded it to unsupported). No 422, no unselected additions, correct cell scoping. Evidence: job 21d16aeddfe6cec15008bc22, old/new refs in scen-diff output.
OBS-1 (non-blocking): partial_fulfillment event wording "3 citations were requested and 2 were matched" appears in P4 (1 book selected) and full/fil (3 books) — `citations.length` counts regenerated cell lines (2 kept + 1 added), not selected books. Misleading but pre-existing; not a regression from this work.
