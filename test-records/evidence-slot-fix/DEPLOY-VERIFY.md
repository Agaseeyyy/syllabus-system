# §76 deploy verification (2026-11-22)

Automatic CI/CD on push to `Agaseeyyy/main`. The code/tests commit `71775daa` and the records/handoff
commit `a21fee51` were pushed together; this final docs-only commit keeps the same
fast-forward/push invariant and is re-verified below.

## Git equality (verbatim at push of `a21fee51`)

```
feature/user-book-selection HEAD = a21fee513a4f700f100fdbb093cf6de6879b15a9
parent local main (syllabus-system) = a21fee513a4f700f100fdbb093cf6de6879b15a9
Agaseeyyy/main (git ls-remote)        = a21fee513a4f700f100fdbb093cf6de6879b15a9
VPS HEAD (/home/ubuntu/projects/syllabus-system) = a21fee513a4f700f100fdbb093cf6de6879b15a9
VPS git status = (clean)
```

Push result: `To github.com:Agaseeyyy/syllabus-system.git / 110cabfe..a21fee51  feature/user-book-selection -> main`.
Parent local `main` was fast-forwarded with `git merge --ff-only` at each step. No history rewrite,
no force push. The parent repo's pre-existing **untracked** `handoff.md` (91 lines, parent session's
own draft) was preserved as `handoff.parent-session-untracked.md` before the fast-forward — nothing
was deleted or overwritten.

## VPS health (verbatim)

```
pm2 id 3  name syllabus-system  fork  pid 2007901  uptime 18s  status online  ↺ 52
curl -o /dev/null -w '%{http_code}' http://127.0.0.1:5000/api/v1/book-lookup/healthz -> 200
curl -o /dev/null -w '%{http_code}' http://127.0.0.1:3000 -> 200
```

The pm2 restart (uptime 18s at verification) shows CI/CD completed the automatic deploy.
Note: `/api/v1/healthz` and `/healthz` are auth-gated (401 without a session cookie); the public
backend liveness endpoint is `/api/v1/book-lookup/healthz` (200).

## Final docs-only commit (verbatim)

```
feature/user-book-selection HEAD = 9d49cded1119e2d80d08bc5b12d04ffe5eef0d1b
parent local main = 9d49cded1119e2d80d08bc5b12d04ffe5eef0d1b
Agaseeyyy/main = 9d49cded1119e2d80d08bc5b12d04ffe5eef0d1b
VPS HEAD = 9d49cded1119e2d80d08bc5b12d04ffe5eef0d1b
pm2 id 3 syllabus-system online (pid 2007901); backend healthz 200; frontend 200
```

Push result: `To github.com:Agaseeyyy/syllabus-system.git / a21fee51..9d49cded  feature/user-book-selection -> main`.

## Code deployed

`71775daa` — the deterministic evidence-slot selector and its unit tests — plus records/handoff
`a21fee51` and this docs commit. No `ai_config`, migration, DB or history change.
