# Deploy verification — route + retry fixes (§80)

## Commits

```
[feature/user-book-selection dfc635fd] fix(ai): deterministic section regenerate route and bounded INVALID_PLAN planning
 3 files changed, 354 insertions(+), 9 deletions(-)
[feature/user-book-selection 6c8248ca] docs: record route/retry fixes, gates and 8-run live verification (§80)
 59 files changed, 62330 insertions(+)
```

## Git invariant (verbatim)

```
$ cd /home/agaseeyyy/Documents/projects/personal/syllabus-system
$ git merge --ff-only feature/user-book-selection
Updating 66e4da2c..6c8248ca
Fast-forward

$ git push Agaseeyyy main:main
To github.com:Agaseeyyy/syllabus-system.git
   66e4da2c..6c8248ca  main -> main
$ git push Agaseeyyy feature/user-book-selection:feature/user-book-selection
To github.com:Agaseeyyy/syllabus-system.git
   66e4da2c..6c8248ca  feature/user-book-selection -> feature/user-book-selection

$ git rev-parse HEAD main Agaseeyyy/main Agaseeyyy/feature/user-book-selection
6c8248caedfbfce875a0df1bc9b34298bff45bec
6c8248caedfbfce875a0df1bc9b34298bff45bec
6c8248caedfbfce875a0df1bc9b34298bff45bec
6c8248caedfbfce875a0df1bc9b34298bff45bec

$ cd /home/agaseeyyy/Documents/projects/personal/syllabus-system-book-selection && git rev-parse HEAD
6c8248caedfbfce875a0df1bc9b34298bff45bec
```

## VPS (SSH `my-oracle-vps`, after CI/CD)

```
$ cd /home/ubuntu/projects/syllabus-system && git rev-parse HEAD && git rev-parse --abbrev-ref HEAD
6c8248caedfbfce875a0df1bc9b34298bff45bec
main
$ git status --short
(empty — clean tracked tree)

$ pm2 list
│ id │ name            │ mode │ pid     │ uptime │ ↺  │ status  │ user   │
│ 3  │ syllabus-system │ fork │ 2024721 │ 85s    │ 61 │ online  │ ubuntu │

$ curl -s -o /dev/null -w "healthz:%{http_code}\n" http://localhost:5000/api/v1/book-lookup/healthz
healthz:200
$ curl -s -o /dev/null -w "frontend:%{http_code}\n" http://localhost:3000/
frontend:200
```

All five refs are equal at `6c8248ca` (the records/handoff commit, which also
contains the code fixes from `dfc635fd`): feature worktree = parent local
`main` = `Agaseeyyy/main` = `Agaseeyyy/feature/user-book-selection` = VPS HEAD.
No `ai_config`, no migrations, no history rewrite and no force push were used.
Pre-existing uncommitted user work in both local worktrees was left untouched.
