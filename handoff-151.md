# Handoff §151 — compact per-week instructor override

Base `3fdf170d`. Code commits `2a0d47eb` (backend contract) + `fd794e1b` (frontend surface); this file and `test-records/selected-book-override/REPORT.md` are the docs commit. Full detail in that report; numbers-first summary here.

1. **Contract.** Exclusive full/auto attaches ONE `unsupported_selection` question on the learning-plan group's persisted metadata, with `targets:[{rowIndex,week,bookIds,titles}]` derived only from `referenceReview.suitableReadings` where a selected book was judged `not_suitable`/`unavailable`. Legacy card shape/options unchanged; no schema migration, no new flag.
2. **Gate.** `include_anyway` requires exact answered target (row + book set) on the current PROPOSED proposal of this draft/instructor; wrong week, wrong book, wider set or no target → 400 `OVERRIDE_OUT_OF_SCOPE` before any job. Per-target PATCH answers leave other weeks answerable. Follow-up week scope uses the week label (row indices drift on empty drafts).
3. **UI.** `SelectedBookOverrideCard` renders above the global card in the copilot panel: compact scrollable list, one row per target, three fixed actions. Global `ClarificationCard` untouched and suppressed only while a target question exists.
4. **Tests.** Backend 169/169 focused; new 7/7. Frontend new 12/12; full suite 325/326 (one pre-existing `topic-sdgs` failure confirmed at base).
5. **Live.** Clone, oracle off: job `de116cd951f3200adab3888e`, proposal `prop_c9c329c229a73593258aa166`, 9 targets, 4 selected citations / 0 non-selected. Out-of-target 400 with 0 jobs; three PATCH 200 answers persisted (include/move/exclude); include follow-up mapped only the answered week. No user-draft write, no apply.
6. **Deploy.** FF push both remote branches; parent `main` FF merge; supervisor auto-restart; healthz 200; prod auto-deploy. `:5001` stopped, clone deleted, keys masked.
7. **Undo.** `git revert <docs-commit>` (optional) then `git revert fd794e1b` then `git revert 2a0d47eb`.
8. **Caveat.** Live judge supported the chosen book, so no live `evidence_override` event; the marked-override path is pinned by offline tests. Empty-draft regeneration still renumbers unrelated rows; citation planning was target-scoped.
