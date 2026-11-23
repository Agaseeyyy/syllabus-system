# §92 deploy verification (2026-11-23)

Code commit: `df70bfba` (frontend-only, one revertible commit). Docs/evidence
commits: `d6696d03` (record + handoff), final docs-only commit below. No force
push, no `ai_config`, no migration, no applies.

Fast-forward of parent local `main` before push:

```
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system merge --ff-only feature/user-book-selection
Updating 1929c278..d6696d03
Fast-forward
 .../components/editor/section-ai-diff-parts.tsx    | 42 ++++++++----
 frontend/test/ai-field-diff.test.tsx               | 22 ++++---
 handoff.md                                         | 35 ++++++++++
 test-records/sdg-review-diff/inline/REPORT.md      | 75 ++++++++++++++++++++++
 4 files changed, 152 insertions(+), 22 deletions(-)
 create mode 100644 test-records/sdg-review-diff/inline/REPORT.md
```

FF push output:

```
$ git push Agaseeyyy feature/user-book-selection:feature/user-book-selection feature/user-book-selection:main
To github.com:Agaseeyyy/syllabus-system.git
   1929c278..d6696d03  feature/user-book-selection -> feature/user-book-selection
   1929c278..d6696d03  feature/user-book-selection -> main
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
d6696d0301f8d72782b907dd76d5557375f49017
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system rev-parse HEAD
d6696d0301f8d72782b907dd76d5557375f49017
$ git ls-remote Agaseeyyy refs/heads/main refs/heads/feature/user-book-selection
d6696d0301f8d72782b907dd76d5557375f49017	refs/heads/feature/user-book-selection
d6696d0301f8d72782b907dd76d5557375f49017	refs/heads/main
```

CI/CD is automatic on the `main` push (`.github/workflows/deploy.yml`). No VPS
SSH was performed in this follow-up, so the VPS HEAD was not read directly;
convergence of the four locally/remotely visible refs is proven above and the
VPS is expected to converge via the automatic workflow.
