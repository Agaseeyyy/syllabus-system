# §102 follow-up — deploy verification & handoff (§103)

## Commits (feature worktree `fix/lp-empty-refs-topk-evidence`)
- `e73c498e` **code+tests** — the single revertible fix commit (4 files).
- `daddbd78` **records** — `test-records/citation-overmatch-fix/` (report + 8 live runs + harness).
- `<deploy-doc>` — this file.

## Convergence table

| Ref / host | Before | After | Notes |
|---|---|---|---|
| Feature worktree branch `fix/lp-empty-refs-topk-evidence` | `4310cb22` | `daddbd78` (+ deploy-doc) | code + records |
| `Agaseeyyy/fix/lp-empty-refs-topk-evidence` | `4310cb22` | `daddbd78` (+ deploy-doc) | **clean FF** push, no force |
| Local parent `main` (`/home/…/syllabus-system`) | `7307e020` | `d7a1c0cd` (merge of `daddbd78` into `7307e020`) | `git merge --no-edit daddbd78`; user's 5 commits + prior merge intact; their 45 uncommitted/untracked files untouched |
| `Agaseeyyy/main` | `7307e020` | `d7a1c0cd` | **clean FF** `7307e020..d7a1c0cd` — no force, no history rewrite |
| VPS | — | automatic CI/CD from `Agaseeyyy/main` | deploy is automatic on push; VPS not queried directly |

### Documented divergence from the brief's choreography
The brief stated `Agaseeyyy/main` was at `4310cb22` and that the user's 5 commits were unpushed.
**Verified at push time** (`git ls-remote`, after `git fetch --prune`) that `Agaseeyyy/main` was already
at `7307e020` — the merge commit containing the user's 5 syllabus-import/provider commits. Consequently:
- A direct FF push of the feature commits onto remote `main` was impossible (they branch from `4310cb22`,
  not `7307e020`), and any alternative would have required a forbidden force push.
- The user's commits are **no longer unpushed**; they were already on the remote. Nothing was done to
  rewrite, rebase, revert or selectively push them.
- Adapted choreography (same safety properties, no force push): push feature ref (FF) → merge the fix
  into local parent `main` → FF push local parent `main` (from the exact current remote tip `7307e020`)
  to `Agaseeyyy/main` so CI/CD can deploy. This carries ONLY the new fix/merge on top of what was already
  remote. Local parent and remote main now converge at `d7a1c0cd`; no local divergence remains.
- No `shared/` change → no `shared/dist` rebuild. No `ai_config`, prompt, judge criteria, cap, migration
  or user-draft write.

## Backend restart / verification (parent checkout, :5000)
- Previous parent backend PID `740535` stopped; temporary feature-worktree verification backend stopped.
- Started `node server.js` from `/home/agaseeyyy/Documents/projects/personal/syllabus-system/backend`
  (PID `836146`, log `/tmp/opencode/citation-overmatch-fix/backend-parent.log`).
- `GET /api/v1/book-lookup/healthz` → **200** (9.2 ms).
- Merged parent source contains all new markers: `capOverMatchedMapping`,
  `verified_sources_not_requested`, `deriveEmptyInstructionSegmentRows`, `boundedText`,
  `emptyInstructionSegment`; focused suite from the parent checkout **13/13 pass** — the running
  backend is serving the new guard behavior, not the old exact-count failure.

## Rollback
Single code-commit revert: `git revert e73c498e` on `Agaseeyyy/main`. It restores the exact-count guard
(`effectiveMatchedCount !== expectedSourceCount` → `GENERATION_FAILED`), the old unscoped empty-instruction
plan wiring, and the old truncating evidence bundle. The revert on remote main triggers the same automatic
CI/CD rollback. The records/deploy-doc commits are documentation-only and need no revert. No config, DB,
migration, prompt, cap or user-draft state to roll back; no clones were applied.

## Handoff / caveats
- Live over-match success was observed on run L1a with the pre-cell-text-refinement build; the only later
  code change was which text supplies the capped cell/hash (unit-pinned in `ai-citation-overmatch-fix`).
  Detection, note, deterministic pick and no-failure behavior are unchanged. L1b/L2/L3 did not over-match
  due to judge variance (honest exact/zero-match outcomes), so a final-code over-match live run was not
  obtained within the 8-run budget.
- L4b/L5 confirm FIX B live: week-gap replay now fires on empty-instruction segment LP regeneration.
  `WEEK_GAP_MAX_WEEKS=3` means only the first three empty weeks are replayed; other empty weeks stayed
  honestly uncited. CARE rows untouched.
- L6 (full/auto) shows §102 preserved (11 complete, week-gap 5 replayed) but the job hits the pre-existing
  bibliography-cap defect — unchanged and out of scope.
- L7 (selected-book sanity) and L8 (spare) were not run (8-run budget). Both paths are statically gated off
  from the new behavior; multibook/refusal suites pass.
- Apply-path receipts, revision auto-run, topic/SDG-only generation, chunked full on a third course and
  bibliography/SAR-only multi-section ops remain untested (inherited from §102 §7).
- VPS deploy is automatic; verification here is at the Git remote + local backend level only.
