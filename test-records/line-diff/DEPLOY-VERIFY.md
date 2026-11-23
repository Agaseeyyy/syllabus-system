# §93 deploy verification (2026-11-23)

Code commit: `1b054907` (frontend-only, one revertible commit). Docs/evidence
commit: `3ba3379b` (record + handoff), final docs-only commit below. No force
push, no `ai_config`, no migration, no applies.

Fast-forward of parent local `main` before push:

```
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system merge --ff-only feature/user-book-selection
Updating 2c0ea986..3ba3379b
Fast-forward
 .../components/editor/inline-rich-text-diff.tsx    | 302 +++++++++++++++++++++
 .../components/editor/section-ai-diff-parts.tsx    |  54 ++--
 frontend/test/ai-field-diff.test.tsx               |  83 +++---
 frontend/test/ai-operation-review.test.tsx         |  19 ++-
 frontend/test/inline-rich-text-diff.test.tsx       | 164 +++++++++++
 frontend/test/rich-text-ai-diff.test.tsx           |  16 +-
 handoff.md                                         |  41 +++
 test-records/line-diff/REPORT.md                   |  85 ++++++++++
 8 files changed, 667 insertions(+), 97 deletions(-)
```

FF push output:

```
$ git push Agaseeyyy feature/user-book-selection:feature/user-book-selection feature/user-book-selection:main
To github.com:Agaseeyyy/syllabus-system.git
   2c0ea986..3ba3379b  feature/user-book-selection -> feature/user-book-selection
   2c0ea986..3ba3379b  feature/user-book-selection -> main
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
3ba3379b5742f1e1a6de748423f109159cdeea80
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system rev-parse HEAD
3ba3379b5742f1e1a6de748423f109159cdeea80
$ git ls-remote Agaseeyyy refs/heads/main refs/heads/feature/user-book-selection
3ba3379b5742f1e1a6de748423f109159cdeea80	refs/heads/feature/user-book-selection
3ba3379b5742f1e1a6de748423f109159cdeea80	refs/heads/main
```

CI/CD is automatic on the `main` push (`.github/workflows/deploy.yml`). No VPS
SSH was performed in this follow-up, so the VPS HEAD was not read directly;
convergence of the four locally/remotely visible refs is proven above and the
VPS is expected to converge via the automatic workflow.
