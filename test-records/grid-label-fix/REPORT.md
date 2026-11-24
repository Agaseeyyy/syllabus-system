# §110 — Redundant in-cell "Content Area" label in the Learning Plan editor grid (2026-11-25)

§108 and §109 were taken by concurrent work before this record; §110 is the next free entry.

## Screenshot disambiguation (STEP 0)

Source: `/tmp/opencode/uploads/ace825df-cbc3-49ec-b754-54b1e33c404d/image.png`.

- **Screen:** the **draft editor loop grid** (all-rows table view) for the Learning Plan, **not** the AI review grid. Evidence: the in-cell card contains a rich-text value plus a `Topic SDGs` label and a `Choose Sustainable Development Goals` picker — `TopicSdgField` only exists in the editor (`paginated-loop-grid.tsx` / `loop-row-fields.tsx`). The AI review grid (`SectionAiDiffGrid`) renders `AiFieldDiff` with Accept/Reject controls and no SDG picker.
- **Exact redundancy:** the table column header at the top reads **"Content Area"** (next to a cut-off "Res…" = Resources column). Each row's cell then renders a bordered card whose **in-cell heading** also reads **"Content Area"** with a horizontal divider beneath it, followed by the value ("Course Overview and Pre-Assessment", "Node.js Fundamentals" with its list) and the Topic SDGs picker. The removed label is that **per-row in-cell card heading** — a duplicate of the column header, repeated on every row. The column header itself is kept.
- Not an in-cell heading in `section-ai-diff.tsx:379` and not the AI grid's `toSafeHeaderCase(col.label)` header: the screenshot's SDG picker rules those out.

## Base and concurrency

- Start of task: feature worktree `fix/empty-warning-all-sections` and parent checkout `/home/.../syllabus-system` (`main`) both at **`f1078bf5`**; `git fetch Agaseeyyy` reported `Agaseeyyy/main` = **`f1078bf5`** (0/0 with local HEAD).
- Concurrent commits landed while the fix was being prepared: `82707be4` (warning scope fix), `8c973cf0` (§108 docs), `a1c02d07` (Import Notes banner removal). None touched the four files owned by this task. §108 is therefore taken; this entry is **§109**.
- Before the code commit and before each push: `git fetch Agaseeyyy` re-run, local HEAD integrated onto the fetched tip; **no force push**. My work was still uncommitted when `a1c02d07` landed, so the code commit was made directly on top of the latest local tip (no rebase of a local commit was needed).

## Fix — one revertible code+tests commit `0b4976c6`

Display-only; no data, schema, template, migration or `ai_config` change; no draft writes.

- `frontend/src/modules/syllabus/components/editor/click-to-edit-field.tsx`: new optional `hideFieldLabel?: boolean` (default `false`). The field-header block (label + divider) is rendered only when the label is shown **or** there is real header content to preserve (`extraHeaderActions`, `isAutoFilled`, `isFixed`, `isLockedByOther`, or pending AI accept/reject). With `hideFieldLabel` alone, the redundant heading and its divider are omitted while the value body and footer stay byte-identical.
- `frontend/src/modules/syllabus/components/editor/topic-sdg-field.tsx`: forwards `hideFieldLabel` to `ClickToEditField`. The `label` string is still used for the editor placeholder/aria labels and the `… topic SDGs` button name.
- `frontend/src/modules/syllabus/components/editor/paginated-loop-grid.tsx:138`: passes `hideFieldLabel` **only** at the `TopicSdgField` call site in the grid. Every other field/cell in the grid renders unchanged, as do `loop-row-fields.tsx` (stepper/fields view), `list-loop-fields.tsx`, `variable-section-editor.tsx`, `managed-signatory-field-editor.tsx`, and `creation-sdg-panel.tsx` — none pass the flag, so all their labels stay.
- `frontend/test/grid-content-area-label.test.tsx`: 2 focused tests. (1) `ClickToEditField` label visible by default, absent with `hideFieldLabel`, value still rendered. (2) `PaginatedLoopGrid` with a Learning Plan section: exactly one "Content Area" text node (the column header) remains, no in-cell duplicate, while the value and `Topic SDGs` footer remain.

**Deliberately KEPT:** the "Content Area" column header; stepper/fields-view labels (all sections); "Topic SDGs" footer label; all AI review grid/stepper field headers; "Resources" and every other column label; placeholder/aria text derived from `label`.

## Gates (focused only)

- `npx vitest run test/grid-content-area-label.test.tsx test/ai-operation-review.test.tsx` → **2 files, 15/15 passed** (2 new + 13 existing). No existing expectation changed.
- `npx tsc --noEmit` → exit **0**. `npx eslint` on the 4 changed files → exit **0**.
- No full suite, no browser runs (defense-day scope; unit proof only).
- Caveat: `test/topic-sdgs.test.tsx` has one **pre-existing** failure ("Selections preselects SDGs from the current mapped course header…", `:64`, checkbox not found). It was reproduced with the three source files restored from HEAD, so it is not caused by this change; that test mocks `ClickToEditField` and does not exercise the edited site. It is excluded from the green run above.

## Deploy / convergence

- Feature branch pushed and `Agaseeyyy/main` fast-forwarded only after `git fetch Agaseeyyy`; clean FF, no force push. Remote tip at start `f1078bf5`; concurrent `82707be4` / `8c973cf0` (§108) integrated; `a1c02d07` also integrated locally before this commit.
- Parent checkout `main` merged (regular merge, preserving user commits).
- Frontend-only: backend `:5000` **not restarted**. One health check: `GET /api/v1/book-lookup/healthz` → HTTP **200**. CI/CD deploys main.
- No migration, no `ai_config` change, no user-draft writes.

## Rollback

`git revert 0b4976c6` restores the in-cell label and removes the two tests. Docs commits may stay. No backend/data rollback needed.
