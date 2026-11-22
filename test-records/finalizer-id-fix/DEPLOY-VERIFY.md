# Deploy verification — catalog-ID finalizer match (§83)

## Commits

```
[feature/user-book-selection 37c39173] fix(ai): match finalizer operation payloads by catalog link id
 2 files changed, 97 insertions(+), 2 deletions(-)
[feature/user-book-selection 6c368b13] docs: record §83 catalog-ID finalizer gates and clone live verification
 43 files changed, 26390 insertions(+)
```

## Git invariant (verbatim)

```
$ cd /home/agaseeyyy/Documents/projects/personal/syllabus-system
$ git merge --ff-only feature/user-book-selection
Updating 8eaa7f6c..6c368b13
Fast-forward

$ git push Agaseeyyy 6c368b13:refs/heads/main
To github.com:Agaseeyyy/syllabus-system.git
   8eaa7f6c..6c368b13  6c368b13 -> main
$ git push Agaseeyyy 6c368b13:refs/heads/feature/user-book-selection
To github.com:Agaseeyyy/syllabus-system.git
   8eaa7f6c..6c368b13  6c368b13 -> feature/user-book-selection

$ cd <feature worktree> && git rev-parse HEAD
6c368b13266d147c58e9ed6c7dcdb925ea71f853
$ cd <parent main> && git rev-parse HEAD
6c368b13266d147c58e9ed6c7dcdb925ea71f853
$ git rev-parse Agaseeyyy/main Agaseeyyy/feature/user-book-selection
6c368b13266d147c58e9ed6c7dcdb925ea71f853
6c368b13266d147c58e9ed6c7dcdb925ea71f853

$ ssh my-oracle-vps 'cd /home/ubuntu/projects/syllabus-system && git rev-parse HEAD && git rev-parse --abbrev-ref HEAD && git status --short | wc -l'
6c368b13266d147c58e9ed6c7dcdb925ea71f853
main
0
```

All five refs equal at `6c368b13`: feature worktree = parent local `main` =
`Agaseeyyy/main` = `Agaseeyyy/feature/user-book-selection` = VPS HEAD. VPS branch
`main`, clean tracked tree (0 changed files). Pre-existing uncommitted user work
(`frontend/next.config.ts` in the feature worktree,
`backend/scripts/audit-conflated-koha-rows.js` and unrelated untracked files in the
parent main worktree) was left untouched.

## VPS runtime (after automatic CI/CD)

```
$ ssh my-oracle-vps 'export PATH=/home/ubuntu/.nvm/versions/node/v22.23.4/bin:/home/ubuntu/.local/share/pnpm/bin:$PATH; pm2 list | grep syllabus-system'
│ 3  │ syllabus-system    │ default     │ 0.40.7  │ fork    │ 2041959  │ 3m     │ 67   │ online    │ 0%       │ 93.7mb   │ ubuntu   │ disabled │

$ ssh my-oracle-vps 'curl -s -o /dev/null -w "healthz:%{http_code}\n" http://localhost:5000/api/v1/book-lookup/healthz; curl -s -o /dev/null -w "frontend:%{http_code}\n" http://localhost:3000/'
healthz:200
frontend:200
```

pm2 `syllabus-system` id 3 **ONLINE** (↺ 67); both health endpoints 200.
No `ai_config`, no migrations, no apply, no history rewrite, no force push.
CI/CD (`appleboy/ssh-action` on `Agaseeyyy/main`) deployed automatically; no manual
VPS git operation was needed. The final docs-only artifact commit fills the pending
deploy sections in `REPORT.md` and `handoff.md` §83; its automatic deploy leaves all
five refs converged there.
