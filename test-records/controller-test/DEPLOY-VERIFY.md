# Deploy verification — controlled multi-book controller contract (§84)

Production code changed (`reference-postprocess.js`, `ai.service.js`), so the
usual git invariant and VPS checks were run.

## Commits

```
[feature/user-book-selection ecfb5d59] fix(ai): merge engine omission into the gate's multi-book clarification card
 3 files changed, 345 insertions(+), 7 deletions(-)
[feature/user-book-selection 16a9f34d] docs: record §84 controller-level multi-book contract gates
 6 files changed, 14742 insertions(+)
```

## Git invariant (verbatim)

```
$ cd /home/agaseeyyy/Documents/projects/personal/syllabus-system   # parent main worktree
$ git rev-parse HEAD
b88908b376950fa713a07655f9d885da0005512c
$ git merge --ff-only feature/user-book-selection
Updating b88908b3..16a9f34d
Fast-forward

$ git push Agaseeyyy 16a9f34d:refs/heads/main
   b88908b3..16a9f34d  16a9f34d -> main
$ git push Agaseeyyy 16a9f34d:refs/heads/feature/user-book-selection
   b88908b3..16a9f34d  16a9f34d -> feature/user-book-selection

$ cd <feature worktree> && git rev-parse HEAD
16a9f34ddcae25a95f061a4926066ee0443c25f3
$ cd <parent main worktree> && git rev-parse HEAD
16a9f34ddcae25a95f061a4926066ee0443c25f3
$ git -C <parent main> rev-parse Agaseeyyy/main Agaseeyyy/feature/user-book-selection
16a9f34ddcae25a95f061a4926066ee0443c25f3
16a9f34ddcae25a95f061a4926066ee0443c25f3

$ ssh my-oracle-vps 'cd /home/ubuntu/projects/syllabus-system && git rev-parse HEAD && git rev-parse --abbrev-ref HEAD && git status --short | wc -l'
16a9f34ddcae25a95f061a4926066ee0443c25f3
main
0
```

All five refs equal at `16a9f34d`: feature worktree = parent local `main` =
`Agaseeyyy/main` = `Agaseeyyy/feature/user-book-selection` = VPS HEAD. VPS
branch `main`, clean tracked tree. Pre-existing uncommitted user work in both
local worktrees was left untouched. No history rewrite, no force push.

## VPS runtime (after automatic CI/CD)

```
$ ssh my-oracle-vps '... pm2 list'
│ 3 │ syllabus-system │ fork │ ... │ 43s │ ↺ 69 │ online │ ubuntu │

$ curl -s -o /dev/null -w "healthz:%{http_code}\n" http://localhost:5000/api/v1/book-lookup/healthz
healthz:200
$ curl -s -o /dev/null -w "frontend:%{http_code}\n" http://localhost:3000/
frontend:200
```

CI/CD (`appleboy/ssh-action` on `Agaseeyyy/main`) deployed automatically; no
manual VPS git operation was needed. No `ai_config`, no migrations, no apply,
no history rewrite. A final docs-only artifact commit leaves all five refs
converged there after its automatic deploy.
