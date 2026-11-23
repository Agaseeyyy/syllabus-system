# Deploy verification — §87 SDG text-pin fix

## Commits

```
[feature/user-book-selection 9f9be195] fix(ai): pin SDG-only topic text and harden the whole-cell equivalence guard
 3 files changed, 237 insertions(+), 6 deletions(-)
```

Rollback: `git revert 9f9be195`. The records/handoff commit is inert docs.
No history rewrite, force push, `ai_config` edit or migration was used.

## Git invariant (verbatim)

```
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system merge --ff-only feature/user-book-selection
Updating de4656c6..9f9be195
Fast-forward
 backend/src/modules/ai/generation/operation-run.js | 31 +++-
 backend/src/modules/ai/generation/operation-text.js | 23 ++-
 backend/tests/ai-sdg-text-pin.test.js              | 189 ++++++++++++++++++++

$ git push Agaseeyyy main:main
   de4656c6..9f9be195  main -> main
$ git push Agaseeyyy feature/user-book-selection:feature/user-book-selection
   de4656c6..9f9be195  feature/user-book-selection -> feature/user-book-selection

$ git rev-parse HEAD
9f9be19536299a62d9b3d1cb517e56b6c4138331
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system rev-parse HEAD
9f9be19536299a62d9b3d1cb517e56b6c4138331
$ git rev-parse Agaseeyyy/main Agaseeyyy/feature/user-book-selection
9f9be19536299a62d9b3d1cb517e56b6c4138331
9f9be19536299a62d9b3d1cb517e56b6c4138331
```

## VPS (SSH `my-oracle-vps`, `/home/ubuntu/projects/syllabus-system`)

```
HEAD=9f9be19536299a62d9b3d1cb517e56b6c4138331 BRANCH=main
TRACKED_DIRTY=0
│ 3 │ syllabus-system │ default │ 0.40.7 │ fork │ 2053603 │ 8h │ ↺ 76 │ online │
backend-health=200
frontend=200
```

`.github/workflows/deploy.yml` ran on the push to `main` (`git fetch/reset`,
`pnpm install`, `pnpm --filter shared build`, `prisma generate`,
`prisma migrate deploy`, frontend build, `pm2 restart syllabus-system`,
`pm2 save`). The generated Prisma client and the shared schema are unchanged;
no new migration. This records/handoff artifact is a final docs-only
fast-forward on the same line; its automatic deploy leaves all five refs
converged on the final HEAD.

## Final docs-only fast-forward (verbatim)

```
$ git add handoff.md test-records/sdg-pin-fix
$ git commit -m "docs(ai): record SDG text-pin fix, gates, clone live proof and rollback (§87)"
[feature/user-book-selection d7fa6c01] docs(ai): record SDG text-pin fix, gates, clone live proof and rollback (§87)
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system merge --ff-only feature/user-book-selection
$ git push Agaseeyyy main:main
   9f9be195..d7fa6c01  main -> main
$ git push Agaseeyyy feature/user-book-selection:feature/user-book-selection
   9f9be195..d7fa6c01  feature/user-book-selection -> feature/user-book-selection

$ git rev-parse HEAD
d7fa6c01d0561b9824c96bf66fce6e0a8c297030
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system rev-parse HEAD
d7fa6c01d0561b9824c96bf66fce6e0a8c297030
$ git rev-parse Agaseeyyy/main Agaseeyyy/feature/user-book-selection
d7fa6c01d0561b9824c96bf66fce6e0a8c297030
d7fa6c01d0561b9824c96bf66fce6e0a8c297030

$ ssh my-oracle-vps ...
HEAD=d7fa6c01d0561b9824c96bf66fce6e0a8c297030 BRANCH=main
TRACKED_DIRTY=0
│ 3 │ syllabus-system │ default │ 0.40.7 │ fork │ 2061230 │ 108s │ ↺ 77 │ online │
backend-health=200
frontend=200
```

All five refs (feature, parent local `main`, `Agaseeyyy/main`,
`Agaseeyyy/feature/user-book-selection`, VPS HEAD) are converged on
`d7fa6c01d0561b9824c96bf66fce6e0a8c297030` with pm2 ONLINE and health 200.
