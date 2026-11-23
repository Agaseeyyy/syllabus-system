# Deploy verification — §89 SDG-only review diff

## Code commit deployed

```
c68287744e09ab5b347b1af3371774753ba6b856  fix(ai-review): show SDG-only topic changes without striking through unchanged text
```

Rollback: `git revert c68287744e09ab5b347b1af3371774753ba6b856`.
No backend, `ai_config`, migration, history rewrite or force push. Pre-existing
unrelated user work (modified `frontend/next.config.ts`, two backend logs and many
untracked files in both checkouts) was left untouched and never staged.

## Git invariant (verbatim)

```
$ cd /home/agaseeyyy/Documents/projects/personal/syllabus-system   # parent local main
$ git merge --ff-only c68287744e09ab5b347b1af3371774753ba6b856
Updating 3615940e..c6828774
Fast-forward
 .../components/editor/section-ai-diff-parts.tsx    | 74 ++++++++++++++++++++--
 frontend/test/ai-field-diff.test.tsx               | 70 +++++++++++++++++++-
 2 files changed, 138 insertions(+), 6 deletions(-)

$ cd /home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection
$ git push Agaseeyyy feature/user-book-selection
To github.com:Agaseeyyy/syllabus-system.git
   3615940e..c6828774  feature/user-book-selection -> feature/user-book-selection

$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system push Agaseeyyy main
To github.com:Agaseeyyy/syllabus-system.git
   3615940e..c6828774  main -> main

$ git rev-parse HEAD                                   # feature worktree
c68287744e09ab5b347b1af3371774753ba6b856
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system rev-parse HEAD
c68287744e09ab5b347b1af3371774753ba6b856
$ git ls-remote Agaseeyyy refs/heads/main | cut -f1
c68287744e09ab5b347b1af3371774753ba6b856
$ git ls-remote Agaseeyyy refs/heads/feature/user-book-selection | cut -f1
c68287744e09ab5b347b1af3371774753ba6b856
```

## VPS after automatic CI/CD (SSH `my-oracle-vps`, `/home/ubuntu/projects/syllabus-system`)

Verbatim (first check before the workflow finished, second after):

```
HEAD=c68287744e09ab5b347b1af3371774753ba6b856 BRANCH=main TRACKED_DIRTY=0
│ 3  │ syllabus-system │ default │ 0.40.7 │ fork │ 2066445 │ 50m │ 83 │ online │ 0% │ 100.3mb │ ubuntu │ disabled │
backend-health=200
frontend=200

HEAD=c68287744e09ab5b347b1af3371774753ba6b856
│ status │ online │
│ restarts │ 84 │
│ uptime │ 81s │
backend-health=200
frontend=200
```

The workflow (`.github/workflows/deploy.yml`) fetches/resets to `origin/main`,
installs, builds shared + frontend, runs `prisma migrate deploy` (no new
migrations in this change), rebuilds, restarts pm2 and saves. The second check
confirms the restart (restarts 83 -> 84, uptime 81s) and healthy endpoints.
`pm2` needs `~/.nvm/versions/node/v22.23.4/bin` and
`~/.local/share/pnpm` on `PATH` in the non-interactive shell.

The final docs/evidence commit is a strict fast-forward on this same line; its
automatic deploy leaves all five refs converged on its own HEAD.
