# SIAS term-load integration — historical implementation receipt

> Superseded on 2026-11-27: the term-table prototype and its CLI were replaced
> by add-only course rosters. This file is kept only as a record of the earlier
> validation; see `SIAS_RPA_INTEGRATION.md` for the current design.

Date: 2026-11-25
Branch: `feature/sias-course-assignment-rpa`
Base: `532f563d` (same commit as production)
Worktree: `syllabus-system-rpa`

## Scope

Term-scoped teaching assignments pulled from SIAS subject loads. The standing
`CurriculumCourse.instructors` roster remains the fallback for terms that have
no rows. No schedule writes and no SIAS call on a user request path.

Decisions:

- Pull SIAS subject loads; do not push schedules.
- First runnable surface is a CLI on the production host.
- SIAS instructor identity is `User.siasInstructorCode`, set in the admin Users
  table.

## Changed

| Area | Files |
| --- | --- |
| SIAS module | `backend/src/modules/sias/{client,normalize,index}.js` |
| Authorization | `courses.service.js`, `courses.controller.js`, `syllabus.service.js`, `syllabus-import.service.js` |
| Identity UI/API | `PATCH /api/v1/users/:id/sias-code`, Users table column |
| Boundaries | `backend/eslint.config.mjs` policies for `courses -> settings/sias` and `syllabus -> sias` |
| Tests | `backend/tests/sias-*.test.js`, two `users-list` cases |

## Validation

| Gate | Result |
| --- | --- |
| SIAS unit suites (prototype) | 43/43 pass |
| `users-list.test.js` | 20/20 pass |
| ESLint on changed backend files | pass |
| ESLint on changed frontend files | pass |
| Frontend `tsc --noEmit` | pass |
| Migration on a scratch copy of the prod clone | applied; Prisma diff reported no schema drift |
| Apply against the scratch clone | 1 row created, curriculum resolved (BSIT, year 2, 1st Semester), two schedules merged |
| Second apply | 1 unchanged, 0 created, 0 updated |
| Resolver on the scratch clone | assigned `true`, other instructor `false`, unsynced term `null` |
| Instructor picker on the scratch clone | returns IT 101 with the BSIT placement from the term row |
| Prototype CLI against a local mock SIAS | login, faculties, subject-load, and apply all completed |
| Mock instructor account | surfaces the `/faculties/` 403 and lists the account's own classes |
| Scoped prototype run | stamps code and name onto rows, skips `/faculties/`, and writes scoped rows |
| Captured payload replay | produced the same report with no SIAS credentials |
| Full backend suite | 51 failures in the worktree vs 59 on `main`; no SIAS-related new failure. The two worktree-only lines are environmental: the gitignored `tests/fixtures/grounding-evaluation.json` and one flaky grid test. The ten `main`-only lines are flaky AI tests that passed in the worktree run |

The scratch clone check used a temporary `sias_migration_test` database created
from `syllabus_catalog_prod_clone_20261103`; it was not the production database.

## Not yet done

- No real SIAS response has been captured. The Postman collection has no
  response bodies, so `normalize.js` accepts the common wrappers and key
  spellings and reports unrecognized rows instead of guessing.
- No production credentials were added; capturing observed response shapes is
  the next contract gate.
- The scheduled job and Courses-page card superseded this prototype's surface.

## Rollback

Superseded. The current roster links are add-only, so the app never has to
roll back a term snapshot; instructors are removed only through the existing
manual assign dialog.
