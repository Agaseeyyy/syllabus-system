# §91 deploy verification (2026-11-23)

Code commit: `c9916c8a95852c18cea095b21d4ff7b071efb24b` (frontend-only, one
revertible commit). Docs/evidence commits: `41cca53b` (record + handoff), final
docs-only commit below. No force push, no `ai_config`, no migration, no applies.

Fast-forward of parent local `main` before push:

```
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system merge --ff-only feature/user-book-selection
Updating 4806d6fe..41cca53b
Fast-forward
```

FF push output:

```
$ git push Agaseeyyy feature/user-book-selection:feature/user-book-selection feature/user-book-selection:main
To github.com:Agaseeyyy/syllabus-system.git
   4806d6fe..41cca53b  feature/user-book-selection -> feature/user-book-selection
   4806d6fe..41cca53b  feature/user-book-selection -> main
```

One health check (per the focused-verification policy):

```
$ curl -s -o /dev/null -w "backend-health=%{http_code}\n" http://localhost:5000/api/v1/book-lookup/healthz
backend-health=200
$ curl -s -o /dev/null -w "frontend=%{http_code}\n" http://localhost:3000/
frontend=200
```

Ref convergence after the push:

```
$ git rev-parse HEAD                                  # feature worktree
41cca53b72839e447629f0e6b96d7e450bc5db28
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system rev-parse HEAD
41cca53b72839e447629f0e6b96d7e450bc5db28
$ git ls-remote Agaseeyyy refs/heads/main refs/heads/feature/user-book-selection
41cca53b72839e447629f0e6b96d7e450bc5db28	refs/heads/feature/user-book-selection
41cca53b72839e447629f0e6b96d7e450bc5db28	refs/heads/main
```

Final re-check after the docs-only evidence commit:

```
$ git rev-parse HEAD
fcffaf5b7c40ade27f75644fa32f006f317ce37d
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system rev-parse HEAD
fcffaf5b7c40ade27f75644fa32f006f317ce37d
$ git ls-remote Agaseeyyy refs/heads/main refs/heads/feature/user-book-selection
fcffaf5b7c40ade27f75644fa32f006f317ce37d	refs/heads/feature/user-book-selection
fcffaf5b7c40ade27f75644fa32f006f317ce37d	refs/heads/main
```

CI/CD is automatic on the `main` push (`.github/workflows/deploy.yml`). No VPS
SSH was performed in this follow-up, so the VPS HEAD was not read directly;
convergence of the four locally/remotely visible refs is proven above and the
VPS is expected to converge via the automatic workflow.
