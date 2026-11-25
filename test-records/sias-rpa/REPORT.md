# SIAS term-load integration — implementation receipt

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
| Schema/migration | `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261125000000_sias_teaching_assignments/migration.sql` |
| SIAS module | `backend/src/modules/sias/{client,normalize,planner,sync.service,assignment-resolver,index}.js` |
| CLI | `backend/scripts/sias-sync.js` |
| Authorization | `courses.service.js`, `courses.controller.js`, `syllabus.service.js`, `syllabus-import.service.js` |
| Identity UI/API | `PATCH /api/v1/users/:id/sias-code`, Users table column |
| Boundaries | `backend/eslint.config.mjs` policies for `courses -> settings/sias` and `syllabus -> sias` |
| Tests | `backend/tests/sias-*.test.js`, two `users-list` cases |

## Validation

| Gate | Result |
| --- | --- |
| SIAS unit suites (`sias-client`, `sias-normalize`, `sias-planner`, `sias-sync`, `sias-assignment-resolver`) | 43/43 pass |
| `users-list.test.js` | 20/20 pass |
| ESLint on changed backend files | pass |
| ESLint on changed frontend files | pass |
| Frontend `tsc --noEmit` | pass |
| Migration on a scratch copy of the prod clone | applied; Prisma diff reports no `teaching_assignment` drift |
| Apply against the scratch clone | 1 row created, curriculum resolved (BSIT, year 2, 1st Semester), two schedules merged |
| Second apply | 1 unchanged, 0 created, 0 updated |
| Resolver on the scratch clone | assigned `true`, other instructor `false`, unsynced term `null` |
| Instructor picker on the scratch clone | returns IT 101 with the BSIT placement from the term row |
| CLI against a local mock SIAS | login, faculties, subject-load, capture, dry-run, and `--apply` all completed |
| `--discover` against a mock instructor account | prints account username, surfaces the `/faculties/` 403, and lists the account's own classes |
| `--self` against a mock instructor account | reads `/user-account/` + `/class-list`, stamps code and name, skips `/faculties/`, and applies scoped rows |
| `--replay` from the captured files | same report with no SIAS credentials |
| Full backend suite | 51 failures in the worktree vs 59 on `main`; no SIAS-related new failure. The two worktree-only lines are environmental: the gitignored `tests/fixtures/grounding-evaluation.json` and one flaky grid test. The ten `main`-only lines are flaky AI tests that passed in the worktree run |

The scratch clone check used a temporary `sias_migration_test` database created
from `syllabus_catalog_prod_clone_20261103`; it was not the production database.

## Not yet done

- No real SIAS response has been captured. The Postman collection has no
  response bodies, so `normalize.js` accepts the common wrappers and key
  spellings and reports unrecognized rows instead of guessing.
- No production credentials were added. A production dry-run with
  `--capture` is the next contract gate.
- No ADMIN Settings panel or background job. The CLI is the first surface.

## Rollback

The migration is additive. Delete `teaching_assignment` rows for the affected
period (or all `source = SIAS` rows) and the app falls back to the curriculum
roster. Dropping `teaching_assignment` and the two added columns restores the
previous schema; no existing table was altered.
