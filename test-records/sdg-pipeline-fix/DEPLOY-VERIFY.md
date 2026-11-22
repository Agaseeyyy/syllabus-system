# Deploy verification — SDG pipeline fix (§86)

## Commits

```
[feature/user-book-selection 244f9e23] fix(ai): wire SDG value payloads, preserve topic HTML, harden week/linked guards
 8 files changed, 414 insertions(+), 32 deletions(-)
[feature/user-book-selection 2714d48e] docs(ai): record SDG pipeline fix, gates, clone live proof and rollback (§86)
 66 files changed, 67308 insertions(+), 32 deletions(-)
```

Rollback: `git revert 244f9e23` (the docs commit is inert). No history rewrite,
force push, `ai_config` edit or migration was used.

## Git invariant (verbatim)

```
$ git merge --ff-only feature/user-book-selection   # parent /home/agaseeyyy/Documents/projects/personal/syllabus-system
Updating d0a30862..2714d48e
Fast-forward

$ git push Agaseeyyy main:main
   d0a30862..2714d48e  main -> main
$ git push Agaseeyyy feature/user-book-selection:feature/user-book-selection
   d0a30862..2714d48e  feature/user-book-selection -> feature/user-book-selection

$ git rev-parse HEAD main Agaseeyyy/main Agaseeyyy/feature/user-book-selection
2714d48ede5fd9520b5b9a4c04b95ac1e3e3a45a  (x4)
$ cd ../syllabus-system-book-selection && git rev-parse HEAD
2714d48ede5fd9520b5b9a4c04b95ac1e3e3a45a
```

## VPS (SSH `my-oracle-vps`, `/home/ubuntu/projects/syllabus-system`)

```
HEAD=2714d48ede5fd9520b5b9a4c04b95ac1e3e3a45a   branch main, clean tracked tree
│ 3 │ syllabus-system │ default │ fork │ online │ ↺ 75 │
/api/v1/book-lookup/healthz -> 200
frontend -> 200
```

`.github/workflows/deploy.yml` ran `pnpm install`, `pnpm --filter shared build`,
`prisma generate`, `prisma migrate deploy`, `pnpm --filter frontend build`,
`pm2 restart syllabus-system` and `pm2 save` on push to `main`. The shared
schema is unchanged; no new migration. This deploy-verification record is a
final docs-only fast-forward on the same line; its automatic deploy leaves all
five refs converged on the final HEAD.
