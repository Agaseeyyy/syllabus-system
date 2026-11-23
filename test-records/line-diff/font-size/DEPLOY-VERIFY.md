# §96 deploy verification (2026-11-23)

Code commit: `82652a44` (frontend-only, one revertible commit, rebased onto the
parent local `main` tip `39d81b8b`). Docs/evidence commit: `ac21e35d`
(record + handoff §96). No force push, no `ai_config`, no migration, no applies.

Fast-forward of parent local `main` before push:

```
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system merge --ff-only feature/user-book-selection
Updating 39d81b8b..ac21e35d
Fast-forward
 .../components/editor/inline-rich-text-diff.tsx    | 13 ++++--
 .../components/editor/section-ai-diff-parts.tsx    |  4 +-
 frontend/test/inline-rich-text-diff.test.tsx       | 43 ++++++++++++++++++
 handoff.md                                         | 24 ++++++++++
 test-records/line-diff/font-size/REPORT.md         | 51 ++++++++++++++++++++++
 5 files changed, 130 insertions(+), 5 deletions(-)
 create mode 100644 test-records/line-diff/font-size/REPORT.md
```

FF push output:

```
$ git push Agaseeyyy feature/user-book-selection:feature/user-book-selection feature/user-book-selection:main
To github.com:Agaseeyyy/syllabus-system.git
   0348fdf7..ac21e35d  feature/user-book-selection -> feature/user-book-selection
   0348fdf7..ac21e35d  feature/user-book-selection -> main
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
ac21e35d0fe994f4bffa638477b81d8c86b76c06
$ git -C /home/agaseeyyy/Documents/projects/personal/syllabus-system rev-parse HEAD
ac21e35d0fe994f4bffa638477b81d8c86b76c06
$ git ls-remote Agaseeyyy refs/heads/main refs/heads/feature/user-book-selection
ac21e35d0fe994f4bffa638477b81d8c86b76c06	refs/heads/main
ac21e35d0fe994f4bffa638477b81d8c86b76c06	refs/heads/feature/user-book-selection
```

CI/CD is automatic on the `main` push (`.github/workflows/deploy.yml`). No VPS
SSH was performed in this follow-up, so the VPS HEAD was not read directly;
convergence of the four locally/remotely visible refs is proven above and the
VPS is expected to converge via the automatic workflow.
