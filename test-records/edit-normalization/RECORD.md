# §101 — DLO `<ol>` normalization on every edit path + fresh-gen-only rule audit

Scope: bounded edits lost the topic-outcome `<ol>` that fresh generation builds, and
several other fresh-generation-only deterministic rules had never been audited against
the edit paths. Source HEAD at start `fe45b1c7`; worktree `fix/week1-orientation`.
Backend `:5000`, frontend `:3000`, DB `syllabus_catalog_prod_clone_20261103`.
All live work used disposable `EDITNORM-L*` DRAFT clones; no user/source draft was
proposed against or applied to.

## 1. Code commit (one revertible commit)

| Commit | Content |
|---|---|
| `4010b0a4` | shared post-edit DLO normalization at the merge choke point, matching preservation-guard replay, focused tests |

No `shared/` files changed → no `shared/dist` rebuild. No `ai_config`, no migration,
no existing-draft migration. No operation value schema or executor contract change.

## 2. Normalization choke point / diff

- `generation/learning-outcome-list.js`: new `normalizeEditedValue({ value, baseline,
  entry })`. It selects fields by semantic role `learning_outcome` (never by label),
  and normalizes **only cells whose value changed in this edit**. Untouched cells are
  returned by identity (byte-identical); new rows have no baseline counterpart and
  are normalized in full. A scalar learning-outcome variable is normalized only when
  its value changed. `course_outcome`/alignment roles are never selected.
- `generation/delta-merger.js`: `applyGroupToContents` calls the normalizer on the
  target section after every operation branch (REFINE, REPLACE, DELETE, REGENERATE,
  APPEND, document_operations, content ranges/tables, HTML append/list append). This
  is the one merge function invoked by proposal construction/validation
  (`validateProposal`), the bounded-update path (`runAuthorizedUpdatePath`), the
  operation pre-checks, and the apply transaction (`ai-update-apply.service.js`), so
  the candidate cell is normalized **after the operation** and the identical bytes
  are persisted at apply. The operation value schema still carries plain text; no
  markup is accepted by the executor.
- `generation/delta-validator.js` + its two callers: `verifyPreservationInvariants`
  recomputes the operation result to prove no unauthorized cell changed. It now
  replays the same post-edit normalization (via an optional `structure` argument)
  in every recomputation branch (document_operations, content ranges/tables,
  rich-text/text ranges, structured append). Without this, a legitimate `<ol>`
  rebuild is falsely reported as an unauthorized change — exactly the L7 live
  failure that exposed the gap during verification.
- Converter behavior is unchanged: 2+ units → one `<ol><li>…</li></ol>`; manual
  numbering stripped; `<ul>`/`<p>`/`<br>`/newline inputs handled; inline
  `<strong>/<em>/<a>` preserved; a single outcome stays `<p>`; empty/non-string
  unchanged; an existing single `<ol>` is byte-identical; a topic heading outside
  the list is kept outside it.

## 3. Edit implementations covered

`document_operations`, `cells` (incl. field-review partial accepts and outline
reprojection groups), `text_range`, `html_text_ranges`, `content_ranges`,
`content_table_rows/columns`, `append_rows` (new week), `append_text`,
`append_rubric_*`, `append_references`, `html_append_criteria/levels`, list append,
`replace_row`, `delete_row`, `section_rows`/`section_text` (REGENERATE). Every one
routes through `applyGroupToContents`. Full matrix: `AUDIT-MATRIX.md`.

## 4. Tests / gates

- New `backend/tests/ai-edit-dlo-normalization.test.js`: **17/17 pass**. Covers REFINE
  DLO change → `<ol>` with correct count; REFINE topic-only → DLO byte-identical;
  add/delete outcome → `<ol>` grows/shrinks (and single outcome → `<p>`); append new
  week → `<ol>`; REGENERATE with untouched-row preservation; REPLACE; content_ranges;
  document_operations; partial field-review accept; inline formatting + topic heading;
  CO/alignment untouched; the preservation-guard replay regression; and Week‑1 /
  CO-free / SDG / outline invariants.
- Focused batch (new suite + learning-outcome-list, document-operations,
  update-generation-pipeline, fresh-intent, generation-guards, M8-regenerate,
  SDG-pipeline, week1-orientation-guard, scheduled-blocks, linked-sections,
  syllabus-update-integrity, operation-references, crosscutting-fixes, outcome-role,
  richtext-edit, text-insertion, week-violations, grading-criteria-format,
  shared-edit-scope): **329 tests, 327 pass, 2 fail**. The same 2 citation-policy
  stub-shape failures in `ai-update-generation-pipeline.test.js` reproduce unchanged
  on clean `fe45b1c7` (verified by swapping in HEAD versions of the changed sources).
  No failure touches proposal construction, delta merging, or DLO formatting.
- `npx eslint` on all 6 changed source/test files: **exit 0**. No full suite (no
  schema/apply contract change; the preservation helper gained an optional argument
  only, and focused validation suites cover it).

## 5. Live verification — 8 runs, fresh IT 101 clones only

Clones `EDITNORM-L1`…`L8` created from source `cmwti0hwh00056ksecso1i2bz`; all seeded
from a real accepted baseline (`F2-BASE-after-contents.json`, 13 LP rows, 11 `<ol>` DLO
cells, 2 care `<p>N/A</p>`) with zero model calls. `withBookLookup:false`; every
proposal was applied **only** to its disposable clone. Artifacts: `clones.json`,
`L{1..8}-RUN-{payload,submit,poll,apply-request,apply-response,before-contents,
after-contents,analysis}.json`, `matrix.json`, `summary.json`, logs, harness scripts.

| Run | Job / proposal | Terminal | Ops / groups | DLO result (before → after) | Apply |
|---|---|---|---|---|---|
| L1 post-accept GAD | `2a87ad802d322bd147bbf25b` / — | failed `INVALID_GENERATION` | — | whole-list replacement with a changed item count was refused by the executor's pre-existing list-shape guard (model variance) | none |
| L2 post-accept RAI | `fb329e2ad9a75c8dccc854d6` / `prop_3aecd1db06cb5544759a3e9e` | done | LP 2 document ops + outline reprojection group | row 11 `<ol>` 3 → **4** `<li>`; RAI in DLO | 200 |
| L3 reword a topic | `bc098d1bef135314fabcef3b` / `prop_d1a510b54eec9caccf264254` | done | LP 1 doc op + outline group | row 2 DLO **byte-identical** (`<ol>` 3 → 3) while the row changed | 200 |
| L4 add an outcome | `c27b5cb39c5b5f250d7ce3a9` / `prop_4c62a2b54f1b4e37e9f32da7` | done | LP 1 doc op + outline group | row 2 `<ol>` 3 → **4** `<li>` | 200 |
| L5 delete an outcome | `e7334d998340b0193493b768` / `prop_dbce3c674b0c5b176ef039f0` | done | LP 1 doc op + outline group | row 2 `<ol>` 3 → **2** `<li>` | 200 |
| L6 append a week/row | `9eb704b01da75781083beafc` / — | failed `CONSTRAINT_VIOLATION` | — | instruction named Week 14, which the baseline already covers as Weeks 13–14; the deterministic week guard refused the overlap (harness instruction error) | none |
| L7 LP+outline edit | `73e9a7f1ecce6a6619d493a1` / — | failed `GENERATION_FAILED` | — | exposed a real bug: preservation guard recomputed the operation without post-edit normalization and reported "Changes in course_outline exceed the authorized operations"; **fixed** and covered by a new unit test. Not re-run to honor the 8-run cap. | none |
| L8 SDG-only + Week 1 + CO-free | `f5cdc0c4f33474e89260ec3f` / — | failed `ALREADY_SATISFIED` | — | the selected Week‑6 topic already carried the requested SDG metadata; honest no-op, same terminal as the prior SDG record's L8 | none |

### Verbatim DLO before/after (successful runs)

**L2 — Week 16‑17 DLO, after (4 items, `<ol>` preserved; added RAI outcome highlighted by content):**
```html
<ol><li>Describe information security concepts and common threats.</li><li>Examine the ethical and societal impacts of modern computing.</li><li>Apply responsible AI use and AI ethics principles when using computing tools and developing solutions.</li><li>Apply basic web development techniques to create a web page.</li></ol>
```

**L3 — Week 2‑3 DLO before and after are byte-identical (the topic reword changed the row but not this cell):**
```html
<ol><li>Describe the fundamental concepts of computer systems and their components.</li><li>Examine the functional units of a computer and how they operate together.</li><li>Identify the role of the Information Technology profession in organizations.</li></ol>
```

**L4 — Week 2‑3 DLO after (4 items):**
```html
<ol><li>Describe the fundamental concepts of computer systems and their components.</li><li>Examine the functional units of a computer and how they operate together.</li><li>Identify the role of the Information Technology profession in organizations.</li><li>Explain how the functional units of a computer system work together to process data in an organizational setting.</li></ol>
```

**L5 — Week 2‑3 DLO after (2 items):**
```html
<ol><li>Describe the fundamental concepts of computer systems and their components.</li><li>Examine the functional units of a computer and how they operate together.</li></ol>
```

### Invariants (post-apply, L2–L5)

- DLO: 13 LP rows, **11 `<ol>`**, 2 care `<p>N/A</p>`, **0 with `CO\d+`** in every run.
- Week 1: VMGO / course overview / grading / orientation signals all present.
- References and every non-target section byte-identical; apply 200 in all four runs.
- Outline: L2/L3/L5 each carried an outline reprojection group targeting only the matching week row (L2 outline row 10, L3/L5 row 1).

## 6. Audit result / remaining gaps

DLO `<ol>` is fixed on all edit paths. SDG scoping (explicit request + op instruction,
stray `sdgIds` stripped), LP→outline reprojection (same-proposal atomic group),
references/citations formatting (canonical cell + apply-time catalog/bibliography
guards), grading-criteria normalization (idempotent, fingerprint-variant aware) and
HTML/comparable-text preservation are deterministic and intact on edits. Two gaps
remain prompt-only and need a product decision: **Week‑1 orientation on edits** and
**CO-free DLO on edits**. Options and the full implementation × rule matrix are in
`AUDIT-MATRIX.md`. No evidence/judge/citation rule was weakened.

## 7. Deploy / convergence / rollback

- Backend `f33241b5` is live on :5000 (PID 387929, `node server.js` from the parent
  checkout after restart). One health check: `GET /api/v1/book-lookup/healthz` → **200**.
  No `shared/` files changed, so no `shared/dist` rebuild was needed.
- Parent local `main`, the worktree branch `fix/week1-orientation`, `remotes/Agaseeyyy/main`
  and GitHub `main` all converge at **`f33241b5`** (verified with `git ls-remote`).
  Because the code commit was amended before publication, the parent checkout was
  realigned to the amended commit chain with `git reset --mixed` + a path-scoped
  `git checkout --` (its unrelated local work was preserved); the **push was a normal
  fast-forward** `fe45b1c7..f33241b5` — no force push to any ref. VPS relies on the
  automatic CI/CD pipeline.
- No force push, no `ai_config`, no migration, no draft change. No existing-draft
  migration was performed.
- Rollback: `git revert 4010b0a4`, then fast-forward parent main, push and let CI/CD
  redeploy. The record/handoff commit `f33241b5` may stay; reverting removes the
  normalizer and the preservation replay, with the §97/§98 fresh-generation rules
  unchanged.

## 8. Caveats

- The 8-run live cap was honored. L1 (post-accept GAD) failed on a pre-existing
  whole-list item-count guard under model variance; the same post-accept edit path
  succeeded in L2 with RAI. L6's append instruction collided with an existing
  Weeks 13–14 block; append normalization is covered by unit tests, not live.
- L7 failed live and exposed a preservation-guard bug, which is fixed and unit-tested
  in `4010b0a4`; L7 was not re-run to stay within the cap.
- L8 ended in an honest `ALREADY_SATISFIED` SDG no-op (the clone already carried the
  requested SDG IDs); SDG/week1/CO-free invariants were asserted on the successful
  L2–L5 runs instead.
- Pertaining to the initial live run: the backend was restarted mid-verification to
  pick up the amended code, so L1–L8 were executed against the pre-preservation-fix
  build; the fix is deterministic and covered by a regression test, but a fresh
  end-to-end L7 proof was not captured.
