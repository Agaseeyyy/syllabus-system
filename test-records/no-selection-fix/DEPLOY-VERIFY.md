# §77 deploy verification (2026-11-22)

Automatic CI/CD on push to `Agaseeyyy/main`. Code/tests commit `9b68b42a` and
records/handoff commit `79fd13c1` were pushed together to remote main.

## Git equality (verbatim)

Pushed commits: `9b68b42a` (code + tests), `79fd13c1` (records + handoff §77).
Git equality verified at the push of `79fd13c1` (all four refs identical then; the
following docs-only artifact commit is a strict fast-forward on the same line):

```
feature/user-book-selection                            = 79fd13c14a3b1d03300439bcbd3a2f2eacf283c1
parent local main (syllabus-system)                    = 79fd13c14a3b1d03300439bcbd3a2f2eacf283c1
Agaseeyyy/main (git ls-remote)                         = 79fd13c14a3b1d03300439bcbd3a2f2eacf283c1
VPS HEAD (/home/ubuntu/projects/syllabus-system)       = 79fd13c14a3b1d03300439bcbd3a2f2eacf283c1
VPS branch = main; VPS git status = (clean)
```

Parent local `main` was fast-forwarded with `git merge --ff-only 79fd13c1` before push.
Push result verbatim: `To github.com:Agaseeyyy/syllabus-system.git / 2db39813..79fd13c1  main -> main`.
No history rewrite, no force push, no `ai_config`, no migrations. The parent worktree's own
uncommitted/untracked files (e.g. `frontend/next.config.ts`,
`backend/scripts/audit-conflated-koha-rows.js`) were left untouched and were not committed.

## VPS health (verbatim)

```
pm2 id 3  name syllabus-system  fork  pid 2010890  uptime 29s  ↺ 55  status online
curl -o /dev/null -w '%{http_code}' http://127.0.0.1:5000/api/v1/book-lookup/healthz -> 200
curl -o /dev/null -w '%{http_code}' http://127.0.0.1:3000 -> 200
```

The pm2 restart (uptime 29s at verification, restart count 55) confirms CI/CD completed the
automatic deploy. `/api/v1/healthz` and `/healthz` are auth-gated (401 without a session);
the public backend liveness endpoint is `/api/v1/book-lookup/healthz` (200).

## Code deployed

`9b68b42a` — D (anchored week topics in every no-selection catalog gate) and B (bounded
no-selection week-gap replay), plus unit tests — and records/handoff `79fd13c1`.
Live no-selection proof and remaining gaps are in `REPORT.md` and handoff §77.
