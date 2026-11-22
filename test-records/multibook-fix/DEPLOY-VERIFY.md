# Deploy verification — multi-book partial success (§81)

## Commits

```
[feature/user-book-selection 973dc04b] fix(ai): commit multi-book partial success with missing-selection clarification
 3 files changed, 241 insertions(+), 29 deletions(-)
[feature/user-book-selection dedcad6d] docs: record §81 multibook partial-success gates and live verification
 57 files changed, 35589 insertions(+)
```

## Git invariant (verbatim)

```
$ cd /home/agaseeyyy/Documents/projects/personal/syllabus-system
$ git merge --ff-only feature/user-book-selection
Updating 477b0f99..dedcad6d
Fast-forward

$ git push Agaseeyyy dedcad6d:refs/heads/main
To github.com:Agaseeyyy/syllabus-system.git
   477b0f99..dedcad6d  main -> main
$ git push Agaseeyyy dedcad6d:refs/heads/feature/user-book-selection
To github.com:Agaseeyyy/syllabus-system.git
   477b0f99..dedcad6d  feature/user-book-selection -> feature/user-book-selection

$ cd <feature worktree> && git rev-parse HEAD
dedcad6d245acc69132af581ebd378cda905dde3
$ cd <parent main> && git rev-parse HEAD
dedcad6d245acc69132af581ebd378cda905dde3
$ git -C <parent main> rev-parse Agaseeyyy/main Agaseeyyy/feature/user-book-selection
dedcad6d245acc69132af581ebd378cda905dde3
dedcad6d245acc69132af581ebd378cda905dde3

$ ssh my-oracle-vps 'cd /home/ubuntu/projects/syllabus-system && git rev-parse HEAD && git rev-parse --abbrev-ref HEAD && git status --short | wc -l'
dedcad6d245acc69132af581ebd378cda905dde3
main
0
```

All five refs equal at `dedcad6d`: feature worktree = parent local `main` =
`Agaseeyyy/main` = `Agaseeyyy/feature/user-book-selection` = VPS HEAD. VPS
branch `main`, clean tracked tree (0 changed files). Pre-existing uncommitted
user work in both local worktrees was left untouched.

## VPS runtime (after automatic CI/CD)

```
$ ssh my-oracle-vps 'export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"; export PATH="$HOME/.local/share/pnpm:$PATH"; pm2 list'
│ id │ name            │ mode │ pid     │ uptime │ ↺  │ status │ user   │
│ 3  │ syllabus-system │ fork │ 2036063 │ 41s    │ 63 │ online │ ubuntu │

$ curl -s -o /dev/null -w "healthz:%{http_code}\n" http://localhost:5000/api/v1/book-lookup/healthz
healthz:200
$ curl -s -o /dev/null -w "frontend:%{http_code}\n" http://localhost:3000/
frontend:200
```

No `ai_config`, no migrations, no apply, no history rewrite, no force push.
CI/CD (`appleboy/ssh-action` on `Agaseeyyy/main`) deployed automatically; no
manual VPS git operation was needed. A final docs-only artifact commit
(handoff §81 deploy paragraph + this file) is a strict fast-forward on the same
line; the automatic deploy after that push leaves all five refs converged there.
