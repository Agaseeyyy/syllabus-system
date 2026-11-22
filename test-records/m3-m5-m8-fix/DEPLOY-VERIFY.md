# §78 deploy verification (2026-11-22)

Automatic CI/CD on push to `Agaseeyyy/main`. Code/tests commit `4c459259`
(`fix(ai): repair M3/M5/M8 matrix defects`) and records/handoff §78 commit
`ea2ae4c8` were pushed together to remote main.

## Git equality (verbatim, at push of `ea2ae4c8`)

```
feature/user-book-selection                            = ea2ae4c8a75d79c080d78ac99bc2a4d27cc4c37d
parent local main (syllabus-system)                    = ea2ae4c8a75d79c080d78ac99bc2a4d27cc4c37d
Agaseeyyy/main (git ls-remote)                         = ea2ae4c8a75d79c080d78ac99bc2a4d27cc4c37d
Agaseeyyy/feature/user-book-selection (git ls-remote)  = ea2ae4c8a75d79c080d78ac99bc2a4d27cc4c37d
VPS HEAD (/home/ubuntu/projects/syllabus-system)       = ea2ae4c8a75d79c080d78ac99bc2a4d27cc4c37d
VPS branch = main; VPS git status = (clean)
```

Parent local `main` was fast-forwarded with `git merge --ff-only feature/user-book-selection`
before push. Push results verbatim:

```
To github.com:Agaseeyyy/syllabus-system.git
   b2aadf8a..ea2ae4c8  main -> main
To github.com:Agaseeyyy/syllabus-system.git
   0a11be42..ea2ae4c8  feature/user-book-selection -> feature/user-book-selection
```

No history rewrite, no force push, no `ai_config`, no migrations. The parent worktree's own
uncommitted/untracked files (e.g. `backend/scripts/audit-conflated-koha-rows.js`) and this
worktree's pre-existing `frontend/next.config.ts` / untracked artifacts were left untouched
and were not committed.

## VPS health (verbatim)

```
pm2 id 3  name syllabus-system  fork  pid 2017608  uptime 57s  ↺ 57  status online
curl -o /dev/null -w '%{http_code}' http://127.0.0.1:5000/api/v1/book-lookup/healthz -> 200
curl -o /dev/null -w '%{http_code}' http://127.0.0.1:3000 -> 200
```

The pm2 restart (uptime 57s, restart count 57) confirms CI/CD completed the automatic
deploy. `/healthz` and `/api/v1/healthz` are auth-gated (401 without a session); the public
backend liveness endpoint is `/api/v1/book-lookup/healthz` (200).

## Code deployed

`4c459259` — M3 selected-phase full catalog evidence + truthful zero-match question;
M5 prompt-only actionable INVALID_PLAN clarification with distinct internal events;
M8 REGENERATE core-cell/row-id preservation with reference-mapping rebinding and an
occupancy guard. `ea2ae4c8` adds records and handoff §78. Live proof: `LIVE.md`.
