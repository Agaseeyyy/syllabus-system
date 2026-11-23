# §90 deploy verification (2026-11-23)

Code commit: `68e87edc` (frontend-only). Docs/evidence commits may stay.

```
$ git rev-parse HEAD                                  # feature worktree
3b94dd749850cbe9bb965320dcb39669c550606e
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system rev-parse HEAD
3b94dd749850cbe9bb965320dcb39669c550606e
$ git ls-remote Agaseeyyy refs/heads/main refs/heads/feature/user-book-selection
3b94dd749850cbe9bb965320dcb39669c550606e	refs/heads/feature/user-book-selection
3b94dd749850cbe9bb965320dcb39669c550606e	refs/heads/main
```

FF push output:

```
To github.com:Agaseeyyy/syllabus-system.git
   e2cb238c..3b94dd74  main -> main
To github.com:Agaseeyyy/syllabus-system.git
   e2cb238c..3b94dd74  feature/user-book-selection -> feature/user-book-selection
```

One health check (per the user's focused-verification policy):

```
$ curl -s -o /dev/null -w "backend-health=%{http_code}\n" http://localhost:5000/api/v1/book-lookup/healthz
backend-health=200
$ curl -s -o /dev/null -w "frontend=%{http_code}\n" http://localhost:3000/
frontend=200
```

Final re-check after the docs/evidence artifacts commit (`d0d0d4d6`):

```
$ git rev-parse HEAD
d0d0d4d6f2b9458a0d7dbb28317099c4f62fdbcc
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system rev-parse HEAD
d0d0d4d6f2b9458a0d7dbb28317099c4f62fdbcc
$ git ls-remote Agaseeyyy refs/heads/main refs/heads/feature/user-book-selection
d0d0d4d6f2b9458a0d7dbb28317099c4f62fdbcc	refs/heads/feature/user-book-selection
d0d0d4d6f2b9458a0d7dbb28317099c4f62fdbcc	refs/heads/main
```

CI/CD is automatic on the `main` push (`.github/workflows/deploy.yml`). No SSH
to the VPS and no prod browser matrix were performed in this follow-up, so the
VPS HEAD was not read directly; convergence of the four locally/remotely
visible refs is proven above, and the VPS is expected to converge via the
automatic workflow. No force push, no `ai_config`, no migration, no applies to
user drafts.
