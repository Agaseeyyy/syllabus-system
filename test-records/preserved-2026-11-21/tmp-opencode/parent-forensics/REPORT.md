# Forensic report: parent worktree shows pre-§63 tree with HEAD = 5d1f4343

Parent: `/home/agaseeyyy/Documents/projects/personal/syllabus-system`
Feature worktree: `/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection`
Investigation: read-only (no writes, no git mutations in either worktree).

---

## 1. Causal explanation (verdict)

**The parent's `main` ref was advanced to the §63 commit *without a checkout*, leaving a stale pre-§63 working tree. This is NOT an active post-§63 revert by a script/agent.**

Chain of events supported by the evidence:

1. §63 was developed and committed **in the feature worktree** on `feature/user-book-selection`:
   - `60e161da` 21:15:14 → `90c2ce3f` 21:15:33 → `5d1f4343` 21:15:40 (all +0800, 2026-11-20).
2. At **21:16:13** (+0800, 2026-11-20), the parent's `main` ref jumped straight from
   `727654f0` (§62) to `5d1f4343` (§63). This is a fast-forward (`727654f0` is an ancestor
   of `5d1f4343`), but the **branch reflog message is empty** — a hallmark of a programmatic
   ref move (`git update-ref` / `git branch -f` / equivalent API), *not* a `checkout`, `merge`,
   `pull`, or `commit` (all of which leave a descriptive message and normally write the tree).
3. The parent's `HEAD` is a symbolic ref to `main` (`symbolic-ref HEAD` = `refs/heads/main`),
   so HEAD now resolves to `5d1f4343` — but the working tree and index were never updated and
   still contain `727654f0` (§62) content.
4. At **22:27:46 and 22:27:49** (+0800) two `git reset` commands ran in the parent
   (`reset: moving to HEAD`). A plain/mixed `git reset` re-points HEAD and resets the index
   to `5d1f4343` but deliberately **does not touch working-tree files**, so the mismatch was
   preserved rather than fixed. (These wrote HEAD reflog entries only.)
5. Net state: `HEAD`/`main` = `5d1f4343`, working tree = pre-§63. `git status` reports 104
   entries (10 M + 50 D + 44 ??); the 60 tracked entries are **exactly the §63 delta in reverse**
   — `git diff 727654f0 5d1f4343` touches 59 files, and the deleted files
   (`already-satisfied.js`, `ai-already-satisfied.test.js`, all `test-records/round63/*`) are
   precisely the files §63 added.

### Why it is not an active revert
- Every one of the 10 modified files has an mtime **before** all four commits (newest =
  `INSTRUCTOR_COURSE_SELECTION_FIXES_HANDOFF.md` at 2026-11-20 02:17:48, ~19 h before §63).
- No file among the reverts has an mtime newer than `5d1f4343`'s commit time (21:15:40).
  A revert performed *after* §63 would have left post-21:15:40 mtimes; none exist.
- The 50 deleted files simply do not exist on disk, and `git diff --quiet 727654f0 -- <file>`
  confirms the working-tree content of the modified files is byte-identical to the old commit.
  This is the signature of a tree that was never advanced, not a tree that was rewritten back.

### What the evidence cannot distinguish
- **Who/what moved the ref.** No repo script contains `update-ref`, `branch -f`, `git reset`,
  or `merge --ff-only` that could explain it (see §5). The empty reflog message proves a
  programmatic ref write, but cannot tell whether it was an agent/tool calling
  `git update-ref`/`git branch -f`, a direct shell command, or a fast-forward performed from a
  different worktree that happened to target `main`. (The §63 commits themselves live on
  `feature/user-book-selection`, so this was a deliberate cross-ref move.)
- **Whether the two 22:27 `git reset` commands were the same actor as the ref move or a later
  attempted "fix."** They did not change working-tree content, so their intent is unknowable
  from the tree alone.
- The exact git subcommand used for the 21:16 move (`update-ref` vs `branch -f` vs plumbing) —
  all leave the same empty reflog message.

---

## 2. Relevant reflog entries (verbatim)

### Parent `main` ref — `.git/logs/refs/heads/main` (last entry is the smoking gun; empty message after the tab)
```
8862de77a8b57409e9e5553805204b1ee98eb948 5c866ef3631e42c74db70a5bc4cc9e1178dd46f0 Agaseeyyy <bustargaagassi@gmail.com> 1795108123 +0800	merge feature/user-book-selection: Fast-forward
5c866ef3631e42c74db70a5bc4cc9e1178dd46f0 727654f0a1660a74c23431b4b3a407ef77f037a2 Agaseeyyy <bustargaagassi@gmail.com> 1795112268 +0800	merge feature/user-book-selection: Fast-forward
727654f0a1660a74c23431b4b3a407ef77f037a2 5d1f434363426bcc9e040eddae7b57c339b05961 Agaseeyyy <bustargaagassi@gmail.com> 1795180573 +0800
```
`git reflog show main --date=iso` renders the last line as:
```
5d1f4343 main@{2026-11-20 21:16:13 +0800}:
```

### Parent `HEAD` reflog — `.git/logs/HEAD` (tail)
```
5c866ef3631e42c74db70a5bc4cc9e1178dd46f0 727654f0a1660a74c23431b4b3a407ef77f037a2 Agaseeyyy <bustargaagassi@gmail.com> 1795112268 +0800	merge feature/user-book-selection: Fast-forward
5d1f434363426bcc9e040eddae7b57c339b05961 5d1f434363426bcc9e040eddae7b57c339b05961 Agaseeyyy <bustargaagassi@gmail.com> 1795184866 +0800	reset: moving to HEAD
5d1f434363426bcc9e040eddae7b57c339b05961 5d1f434363426bcc9e040eddae7b57c339b05961 Agaseeyyy <bustargaagassi@gmail.com> 1795184869 +0800	reset: moving to HEAD
```
`git reflog --date=iso -40` top entries (verbatim from `log -g`):
```
5d1f4343 HEAD@{2026-11-20 22:27:49 +0800}: reset: moving to HEAD
5d1f4343 HEAD@{2026-11-20 22:27:46 +0800}: reset: moving to HEAD
727654f0 HEAD@{2026-11-20 02:17:48 +0800}: merge feature/user-book-selection: Fast-forward
```

**Note:** No `checkout`, `merge`, `pull`, or `commit` entry ever moves HEAD to `5d1f4343` in the
parent. Its HEAD reflog jumps from `727654f0` (02:17:48) straight to the two resets at 22:27,
while the *branch* reflog shows a silent move at 21:16:13. That divergence is only possible if
`refs/heads/main` was moved directly (HEAD being a symref picks it up without a HEAD reflog entry).

### Feature worktree reflog (relevant window; §63 committed here, then §64)
```
5d1f4343 HEAD@{2026-11-20 21:15:40 +0800}: commit: docs: record reformat verification and already-satisfied outcome (§63)
90c2ce3f HEAD@{2026-11-20 21:15:33 +0800}: commit: test(records): reformat-verification and already-satisfied evidence (§63)
60e161da HEAD@{2026-11-20 21:15:14 +0800}: commit: feat(ai): report already-satisfied citation requests as an outcome, not a failure
727654f0 HEAD@{2026-11-20 02:17:23 +0800}: commit: docs: record formatting-by-path matrix (§62)
...
87792e8a HEAD@{2026-11-20 22:13:35 +0800}: commit: docs: record ops-proposal review rendering fix (§64)
4854ca0e HEAD@{2026-11-20 22:13:22 +0800}: commit: test(records): ops-proposal review rendering evidence (§64)
c25a91f9 HEAD@{2026-11-20 22:13:13 +0800}: commit: fix(ui): render operations-shaped proposals in the AI review panel
```

---

## 3. Commit timestamps used for the before/after test

```
2026-11-20 21:15:14 +0800 60e161da feat(ai): report already-satisfied citation requests as an outcome, not a failure
2026-11-20 21:15:33 +0800 90c2ce3f test(records): reformat-verification and already-satisfied evidence (§63)
2026-11-20 21:15:40 +0800 5d1f4343 docs: record reformat verification and already-satisfied outcome (§63)
2026-11-20 22:13:35 +0800 87792e8a docs: record ops-proposal review rendering fix (§64)
```
"§63 boundary" = 21:15:14–21:15:40 on 2026-11-20.

---

## 4. mtime tables

### 4a. Parent worktree (`main` @ 5d1f4343) — all files pre-§63

| File | mtime (+0800) | vs 60e161da 21:15:14 | vs 90c2ce3f 21:15:33 | vs 5d1f4343 21:15:40 | vs 87792e8a 22:13:35 |
|---|---|---|---|---|---|
| frontend/src/modules/syllabus/components/ai-copilot/ai-copilot-panel.tsx | 2026-11-19 02:35:31 | BEFORE | BEFORE | BEFORE | BEFORE |
| frontend/src/modules/syllabus/components/ai-copilot/generation-status.tsx | 2026-11-19 02:35:31 | BEFORE | BEFORE | BEFORE | BEFORE |
| frontend/src/modules/syllabus/components/draft/draft-syllabus-layout-assistant.tsx | 2026-11-19 02:35:31 | BEFORE | BEFORE | BEFORE | BEFORE |
| frontend/src/modules/syllabus/hooks/use-draft-syllabus-ai.ts | 2026-11-19 02:35:31 | BEFORE | BEFORE | BEFORE | BEFORE |
| frontend/src/modules/syllabus/actions/generate-ai-suggestion.action.ts | 2026-11-19 02:35:31 | BEFORE | BEFORE | BEFORE | BEFORE |
| frontend/src/modules/syllabus/types/ai.ts | 2026-11-19 02:35:31 | BEFORE | BEFORE | BEFORE | BEFORE |
| frontend/test/generation-status-selection.test.tsx | 2026-11-19 02:35:31 | BEFORE | BEFORE | BEFORE | BEFORE |
| backend/src/modules/ai/ai.service.js | 2026-11-20 01:08:43 | BEFORE | BEFORE | BEFORE | BEFORE |
| INSTRUCTOR_COURSE_SELECTION_FIXES_HANDOFF.md | 2026-11-20 02:17:48 | BEFORE | BEFORE | BEFORE | BEFORE |
| backend/scripts/audit-conflated-koha-rows.js | 2026-11-09 05:41:08 | BEFORE | BEFORE | BEFORE | BEFORE |

Additional (deleted files / sample dirs):
- `backend/src/modules/ai/generation/` dir mtime: 2026-11-20 01:08:43 (contains the §63-added `already-satisfied.js`, which is **absent** from the parent tree).
- `backend/tests/` dir mtime: 2026-11-20 01:08:43 (the §63-added `ai-already-satisfied.test.js` is **absent**).
- `test-records/round63/` does **not exist** in the parent working tree (all 48 files show as `D`).

**Zero of the reverted files has an mtime newer than `5d1f4343` (21:15:40).** Newest tracked
modified file is 19 hours older than §63.

### 4b. Feature worktree (`feature/user-book-selection` @ 87792e8a) — work done here

| File | mtime (+0800) | vs 5d1f4343 21:15:40 | Note |
|---|---|---|---|
| frontend/src/modules/syllabus/components/ai-copilot/ai-copilot-panel.tsx | 2026-11-20 21:02:46 | BEFORE | edited ~13 min before §63 commit |
| frontend/src/modules/syllabus/components/ai-copilot/generation-status.tsx | 2026-11-20 21:03:05 | BEFORE | edited pre-commit |
| frontend/src/modules/syllabus/components/draft/draft-syllabus-layout-assistant.tsx | 2026-11-20 21:01:49 | BEFORE | edited pre-commit |
| frontend/src/modules/syllabus/hooks/use-draft-syllabus-ai.ts | 2026-11-20 21:54:38 | AFTER | §64-area follow-up edit |
| frontend/src/modules/syllabus/actions/generate-ai-suggestion.action.ts | 2026-11-20 21:00:38 | BEFORE | edited pre-commit |
| frontend/src/modules/syllabus/types/ai.ts | 2026-11-20 21:02:33 | BEFORE | edited pre-commit |
| frontend/test/generation-status-selection.test.tsx | 2026-11-20 21:03:17 | BEFORE | edited pre-commit |
| backend/src/modules/ai/ai.service.js | 2026-11-20 20:58:42 | BEFORE | edited pre-commit |
| INSTRUCTOR_COURSE_SELECTION_FIXES_HANDOFF.md | 2026-11-20 22:13:01 | AFTER | just before 87792e8a (22:13:35) |
| backend/scripts/audit-conflated-koha-rows.js | 2026-11-09 17:32:49 | BEFORE | old, unchanged |

Interpretation: in the feature worktree the file mtimes cluster around the time of editing
(20:58–21:03), which *precedes* the 21:15 commit timestamps — normal, since commits freeze
already-written content. The two files with post-§63 mtimes (`use-draft-syllabus-ai.ts` 21:54,
`HANDOFF.md` 22:13) belong to the §64 work committed at 22:13:13–22:13:35. The contrast with the
parent (whose files stopped being written on Nov 19/early Nov 20) is what identifies the parent
tree as stale.

---

## 5. Deploy/sync scripts scan

Root `ls -la` and `scripts/` listing: `scripts/` contains only `ai-test-report.html` and
`build-ai-test-report.py` — no deploy/sync/pull scripts.

Grep for `update-ref|branch -f|branch --force|reset --hard|merge --ff-only|git reset|refs/heads/main`
across `scripts`, `.agents`, `.github` in both worktrees returned only:

- `.github/workflows/deploy.yml:38` → `git reset --hard origin/main`
- `.github/workflows/deploy.yml:49` → `# git reset never cleans them, so deleted routes leave stale refs.`

Context (lines 34–40):
```yaml
  cd /home/ubuntu/projects/syllabus-system

  git fetch origin main
  git checkout main
  git reset --hard origin/main
```

**This is not the cause.** It is a GitHub Actions deploy step running on a remote host in
`/home/ubuntu/projects/syllabus-system` (a path unrelated to either local worktree), and a
`--hard` reset would have made the tree match `origin/main`, not left it stale. No local script
that could move `main` without checkout was found. Combined with the empty reflog message, the
most likely explanation is a one-off programmatic/direct ref update by a tool or agent, not a
checked-in script.

---

## 6. Worktree topology

- Parent `.git` is a **directory** (not a `.git` file) → the parent is the **main worktree**, not a linked worktree.
- `git -C <parent> worktree list` (9 worktrees, all sharing one object DB / ref store):
```
/home/agaseeyyy/Documents/projects/personal/syllabus-system                                       5d1f4343 [main]
/home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection                        87792e8a [feature/user-book-selection]
/home/agaseeyyy/Documents/projects/personal/syllabus-system-cutover                               5978e0da [feature/ai-plan-cutover]
/home/agaseeyyy/Documents/projects/personal/syllabus-system-legacy                                6c9029e8 [feature/legacy-ai-hardening]
/home/agaseeyyy/Documents/projects/personal/syllabus-system-rf                                    becbc2f3 [feature/reference-formatting]
/home/agaseeyyy/Documents/projects/personal/syllabus-system-tool-ai                               7ba2cc3d [feature/tool-driven-ai]
/home/agaseeyyy/Documents/projects/personal/syllabus-system/.qoder/worktrees/book-provider-ebsco  8282b761 [worktree-book-provider-ebsco]
/home/agaseeyyy/Documents/projects/personal/syllabus-system/.qoder/worktrees/spike-milestone-a    9ed4cfdf [feat/converged-templates]
/home/agaseeyyy/Documents/projects/personal/syllabus-system/.worktrees/program-standard-fields    73173e75 [feature/program-standard-fields]
```
Because all worktrees share refs, a ref update made from any context is immediately visible to
the parent's HEAD, while each worktree keeps its own independent working tree/index — which is
exactly how `main` could be advanced to a commit whose tree was never checked out in the parent.
`git config` (global and local) has no custom aliases that could hide such a command.

---

## 7. Summary of key numbers

- `rev-parse HEAD main` in parent: both `5d1f434363426bcc9e040eddae7b57c339b05961`.
- `git status --porcelain=v1 | wc -l` in parent: **104** (10 M, 50 D, 44 ??).
- `git diff --name-only | wc -l`: **60** tracked changes; `git diff --cached --name-only`: **0** (index was reset to §63 but working tree not).
- `git diff --stat 727654f0 5d1f4343`: **59 files changed, 14616 insertions(+), 1 deletion(-)** — the §63 delta that the working tree is missing.
- `git merge-base --is-ancestor 727654f0 5d1f4343` → true (fast-forward was possible; no merge commit needed, so a silent ref move was sufficient).
- Direct content check: `git diff --quiet 727654f0 -- backend/src/modules/ai/ai.service.js` and `... frontend/src/modules/syllabus/types/ai.ts` both succeed → parent working tree is byte-identical to the pre-§63 commit for those files.
