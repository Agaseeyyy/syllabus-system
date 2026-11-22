# Deploy verification — Scope "Auto" routing fix (§85)

Production code changed (`ai.service.js`, `request-strategy.js`, frontend hook /
action / rerun helper), so the git invariant and VPS runtime checks were run.

## Commits

```
[feature/user-book-selection adebf0a3] fix(ai): carry Scope Auto so classifier-bound prompts do not hit the full-mode conflict
 9 files changed, 449 insertions(+), 6 deletions(-)
[feature/user-book-selection ac78890d] docs: record §85 Scope Auto routing fix, gates and clone live verification
 62 files changed, 28975 insertions(+), 6 deletions(-)
```

`adebf0a3` is the single code commit: rollback is `git revert adebf0a3`, which
restores the previous `full_mode_conflict` behavior and stops sending `auto`.

## Git invariant (verbatim)

```
$ cd /home/agaseeyyy/Documents/projects/personal/syllabus-system   # parent main worktree
$ git merge --ff-only ac78890d23859400e42ec0ff4d5b1d624f9eb2d6
Updating 791a4773..ac78890d
Fast-forward
$ git push Agaseeyyy ac78890d:refs/heads/main
   791a4773..ac78890d  ac78890d -> main
$ git push Agaseeyyy ac78890d:refs/heads/feature/user-book-selection
   791a4773..ac78890d  ac78890d -> feature/user-book-selection

$ cd <feature worktree> && git rev-parse HEAD
ac78890d23859400e42ec0ff4d5b1d624f9eb2d6
$ cd <parent main worktree> && git rev-parse HEAD
ac78890d23859400e42ec0ff4d5b1d624f9eb2d6
$ git rev-parse Agaseeyyy/main Agaseeyyy/feature/user-book-selection
ac78890d23859400e42ec0ff4d5b1d624f9eb2d6
ac78890d23859400e42ec0ff4d5b1d624f9eb2d6
$ ssh my-oracle-vps 'cd /home/ubuntu/projects/syllabus-system && git rev-parse HEAD && git rev-parse --abbrev-ref HEAD && git status --short | wc -l'
ac78890d23859400e42ec0ff4d5b1d624f9eb2d6
main
0
```

All five refs equal at `ac78890d`: feature worktree = parent local `main` =
`Agaseeyyy/main` = `Agaseeyyy/feature/user-book-selection` = VPS HEAD. VPS
branch `main`, clean tracked tree. Pre-existing uncommitted user work in both
local worktrees was left untouched. No history rewrite, no force push.

## VPS runtime (after automatic CI/CD)

```
$ ssh my-oracle-vps 'export PATH=/home/ubuntu/.nvm/versions/node/v22.23.4/bin:/home/ubuntu/.local/share/pnpm:$PATH; pm2 list'
│ 3 │ syllabus-system │ fork │ ... │ 78s │ ↺ 71 │ online │ ubuntu │

$ curl -s -o /dev/null -w "healthz:%{http_code}\n" http://localhost:5000/api/v1/book-lookup/healthz
healthz:200
$ curl -s -o /dev/null -w "frontend:%{http_code}\n" http://localhost:3000/
frontend:200
```

CI/CD (`appleboy/ssh-action` on `Agaseeyyy/main`) deployed automatically; no
manual VPS git operation was needed. No `ai_config`, no migrations, no apply,
no history rewrite. A final docs-only artifact commit is a strict fast-forward
on the same line; its automatic deploy leaves all five refs converged there.
