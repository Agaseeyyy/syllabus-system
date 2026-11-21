# §75 deploy verification (2026-11-22)

Automatic CI/CD on push to `Agaseeyyy/main`. Verified at the records/docs commit below; any later
docs-only follow-up commit keeps the same fast-forward/push invariant and was re-verified the same way.

## Git equality (verbatim)

```
feature/user-book-selection HEAD = 795daadecc8ae2939b77f605b2e2a91849d488c4
parent local main (syllabus-system) = 795daadecc8ae2939b77f605b2e2a91849d488c4
Agaseeyyy/main (git ls-remote)        = 795daadecc8ae2939b77f605b2e2a91849d488c4
VPS HEAD (/home/ubuntu/projects/syllabus-system) = 795daadecc8ae2939b77f605b2e2a91849d488c4
VPS git status = ## main...origin/main
```

Push result: `To github.com:Agaseeyyy/syllabus-system.git / 36983689..795daade  main -> main`.
Parent local `main` was fast-forwarded (`Updating 925cef62..795daade`, `git merge --ff-only`) before
the push. No history rewrite, no force push.

## VPS health (verbatim)

```
pm2 id 3  name syllabus-system  fork  pid 2004158  uptime 5s  status online  ↺ 50
curl -o /dev/null -w '%{http_code}' http://127.0.0.1:5000/api/v1/book-lookup/healthz -> 200
curl -o /dev/null -w '%{http_code}' http://127.0.0.1:3000 -> 200
```

Note: `/api/v1/healthz` and `/healthz` are auth-gated and return 401 without a session cookie;
the public backend liveness endpoint is `/api/v1/book-lookup/healthz` (200). The pm2 restart
(uptime 5s at verification) shows CI/CD completed the automatic deploy.

## Code deployed

`925cef623c719880ba4ee26f5913090c346f481b` — both fixes (excerpt bundling + reason repair) were
included in the pushed commit and are live on the VPS. The records/docs commit above contains only
handoff §75 and `test-records/bundle-reason-fix/`.
