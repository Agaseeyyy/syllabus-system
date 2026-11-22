# Deploy verification — scaled week-scope citation cap (§82)

## Commits

```
[feature/user-book-selection 30c9b979] fix(ai): scale week-scope citation cap with target section week rows
 7 files changed, 215 insertions(+), 25 deletions(-)
[feature/user-book-selection f235fbd0] docs: record §82 scaled-cap gates and clone live verification
 74 files changed, 44576 insertions(+), 25 deletions(-)
```

## Git invariant (verbatim)

```
$ cd /home/agaseeyyy/Documents/projects/personal/syllabus-system
$ git merge --ff-only feature/user-book-selection
Updating 1d782dff..f235fbd0
Fast-forward

$ git push Agaseeyyy f235fbd0:refs/heads/main
To github.com:Agaseeyyy/syllabus-system.git
   1d782dff..f235fbd0  f235fbd0cf79f7a3c614ec72cbec6dfb08ce49ec -> main
$ git push Agaseeyyy f235fbd0:refs/heads/feature/user-book-selection
To github.com:Agaseeyyy/syllabus-system.git
   1d782dff..f235fbd0  f235fbd0cf79f7a3c614ec72cbec6dfb08ce49ec -> feature/user-book-selection

$ cd <feature worktree> && git rev-parse HEAD
f235fbd0cf79f7a3c614ec72cbec6dfb08ce49ec
$ cd <parent main> && git rev-parse HEAD
f235fbd0cf79f7a3c614ec72cbec6dfb08ce49ec
$ git -C <parent main> rev-parse Agaseeyyy/main Agaseeyyy/feature/user-book-selection
f235fbd0cf79f7a3c614ec72cbec6dfb08ce49ec
f235fbd0cf79f7a3c614ec72cbec6dfb08ce49ec

$ ssh my-oracle-vps 'cd /home/ubuntu/projects/syllabus-system && git rev-parse HEAD && git rev-parse --abbrev-ref HEAD && git status --short | wc -l'
f235fbd0cf79f7a3c614ec72cbec6dfb08ce49ec
main
0
```

All five refs equal at `f235fbd0`: feature worktree = parent local `main` =
`Agaseeyyy/main` = `Agaseeyyy/feature/user-book-selection` = VPS HEAD. VPS
branch `main`, clean tracked tree (0 changed files). Pre-existing uncommitted
user work (`frontend/next.config.ts` and unrelated untracked files) in both
local worktrees was left untouched.

## VPS runtime (after automatic CI/CD)

```
$ ssh my-oracle-vps '...; pm2 list'
│ id │ name            │ mode │ pid     │ uptime │ ↺  │ status │ user   │
│ 3  │ syllabus-system │ fork │ 2039320 │ 30s    │ 65 │ online │ ubuntu │

$ ssh my-oracle-vps 'curl -s -o /dev/null -w "healthz:%{http_code}\n" http://localhost:5000/api/v1/book-lookup/healthz; curl -s -o /dev/null -w "frontend:%{http_code}\n" http://localhost:3000/'
healthz:200
frontend:200
```

No `ai_config`, no migrations, no apply, no history rewrite, no force push.
CI/CD (`appleboy/ssh-action` on `Agaseeyyy/main`) deployed automatically; no
manual VPS git operation was needed. The final docs-only artifact commit fills
the pending deploy sections in `REPORT.md` and `handoff.md` §82; its automatic
deploy leaves all five refs converged there.
