# SIAS RPA Integration — Course Roster Sync

Status: implemented through the Courses-page sync card and the scoped first
sign-in flow. Live SIAS parsing is validated against the fixed RPA API
(`26-1`, instructor-scoped).
Branch: `feature/sias-course-assignment-rpa` (worktree `syllabus-system-rpa`).
Base: `532f563d` (same commit as production).

The authoritative design is `SIAS_RPA_ARCHITECTURE_PLAN.md`.

Decisions accepted:

- Pull SIAS subject loads into the app. No schedule writes.
- SIAS writes `ProgramCourse.instructors` directly. The roster is the union
  of manual and SIAS assignments: SIAS adds instructors and never removes them.
- A full sync replaces the program plan for every program it covers: courses
  that are no longer offered are removed. Manual plan edits are the fallback
  when RPA is unavailable.
- Removal happens only on a complete snapshot. If an instructor fetch fails or
  a course code is ambiguous, the run upserts what it saw but keeps the
  existing plan, so a partial RPA failure cannot delete unseen courses.
- There is no term/section assignment table and no fallback resolver. Old
  syllabi remain self-contained in `Syllabus.contents`.
- Live sync reads the SIAS faculty list, keeps department `CCS`, and queries one
  load per faculty code.
- SIAS instructor identity prefers `User.siasInstructorCode`; when it is empty,
  a department-missing faculty row is matched by unique full name, then by
  unique first+last name for Google accounts without a middle name.
- SIAS exposes no program plan catalog. `GET /api/student-curriculum/?student=`
  is per student and includes grades, so it is not a safe catalog import.
- A local mock API (`backend/scripts/mock-sias.js`) replays captured shapes so
  development does not hammer SIAS.

## 1. Problem

The app stores one instructor roster per program plan placement
(`program_course.instructors`). That roster has no term dimension. Teaching
load in SIAS is per academic period (`25-1`, `25-2`), so the app approximates
the current term by the program plan's recommended semester and by manual roster
edits.

The implementation adds matched SIAS instructors to the standing course roster.
Placements and LEC/LAB components are also synced. A full run replaces each
covered program's plan, so courses no longer offered disappear; requisites and
descriptions survive only on rows that remain. Syllabus rendering is not touched.

### Implemented in this branch

| Piece | File |
| --- | --- |
| SIAS client, token cache, 401 retry | `backend/src/modules/sias/client.js` |
| Period/faculty/subject readers | `backend/src/modules/sias/normalize.js` |
| Bounded concurrency | `backend/src/modules/sias/concurrency.js` |
| Course/placement/component/roster planners | `backend/src/modules/sias/rpa-sync.planner.js` |
| Full and scoped sync services | `backend/src/modules/sias/rpa-sync.service.js`, `instructor-sync.service.js` |
| Faculty cache and scope discovery | `backend/src/modules/sias/faculty-cache.service.js`, `scope.service.js` |
| Routes and scheduled job | `backend/src/modules/sias/sias.routes.js`, `rpa-sync.job.js` |
| Courses-page sync card | `frontend/src/modules/courses/components/rpa-sync-card.tsx` |
| Local mock API | `backend/scripts/mock-sias.js` |
| Shape capture | `backend/scripts/capture-sias-fixtures.js`, `SIAS_API_SHAPES.md` |
| Schema + migration | `User.siasInstructorCode`, `Courses.siasCourseCode`; the old term table was dropped after the roster backfill |
| Admin identity field (optional) | `PATCH /api/v1/users/:id/sias-code`, Users table |

## 2. Running the sync

The active sync is the **Courses-page card** (`POST /v1/sias/sync-now`), which
calls `runRpaSync`. Program Chairs and admins can run it; only admins can use
the per-run "overwrite manual course edits" checkbox.

`runRpaSync` does the following:

1. Reads the active period from `/academic-year` and requires the app's
   `SystemSettings` term to agree.
2. Refreshes `SiasFaculty` from `/faculties/` and builds the query set from the
   discovered scope (when fresh) or the department filter, plus empty-department
   faculty matched to app accounts.
3. Fetches one normalized subject load per instructor code with concurrency 3
   and retries; failed fetches are reported, never silently treated as empty.
4. Builds the subject catalog, upserts courses, replaces the program plan for
   each covered program by `(programId, courseId)`, removes placements for
   courses no longer offered, and writes consistent LEC/LAB `ClassComponent`
   rows.
5. Matches each load row to a user by code, unique full name, then unique
   first+last name, and connects that user to the matching placement's roster.
   Connections are add-only: a manual instructor is never removed, and courses
   outside this run keep their rosters.
6. Records `rosterLinks`, `rosterLinksAdded`, `rosterLinksUnchanged`,
   `rostersUpdated`, `rostersUnchanged`, `placementsCreated`,
   `placementsUpdated`, `placementsUnchanged`, `placementsRemoved`,
   `placementsSkipped`, `unmatchedInstructors`, `unmatchedSubjects`, and
   `unrecognizedRows`, plus an audit entry and status.

A second identical run reports zero added links.

### Sync safety & metadata freeze

- **In-flight guard & advisory lock**: Unscoped `runRpaSync` and
  `applyRpaSyncPreview` share an in-process `syncInFlight` guard that rejects
  concurrent full syncs with `A SIAS sync is already running.` (clearing in
  `finally`). Scoped instructor sign-in syncs (`instructorCode`) bypass this
  in-process guard and serialize on `pg_advisory_xact_lock(hashtext('sias-rpa-sync'))`,
  which `writeRpaSync` acquires at the start of its transaction so two syncs
  cannot write concurrently across processes.
- **Duplicate course guard**: Before creating a course, `writeRpaSync` checks
  for an existing `Courses` row matching `courseCode` (trimmed,
  case-insensitive). If found, it skips creation and records the conflict in
  `duplicateCourses` (attaching to the existing row when the title also
  matches). `planCourses` also returns `coursesSkippedManualList` for skipped
  manual-override courses. A database unique index on
  `lower(btrim("courseCode"))` enforces the same rule against direct writes.
- **Course metadata freeze**: Before a syllabus transitions to `PENDING`
  (`submitForReview`) or `APPROVED` (`approveSyllabus`), `freezeCourseMetadata`
  populates any empty bound course metadata fields in `Syllabus.contents`
  without overwriting existing values. Manual course metadata edits freeze the
  same fields on affected `PENDING`/`APPROVED` syllabi inside the update
  transaction before the course row changes.
- **Two-phase sync preview and apply**:
  - `POST /v1/sias/sync-preview` runs `previewRpaSync` (read-only: does not
    refresh the faculty cache, does not write sync status, and does not take
    the sync lock). It returns a preview report (`coursesToCreate`,
    `coursesToUpdate` with `previousTitle`/`previousUnits`,
    `coursesSkippedManual`, `ambiguousCourses`, `protectedSyllabi` for
    `PENDING`/`APPROVED` syllabi, `failedInstructors`) and a one-time `token`.
    If the faculty cache is empty, it fails with `The SIAS faculty cache is empty. Run a sync or scope discovery first.`
  - `POST /v1/sias/sync-apply` runs `applyRpaSyncPreview`, consuming the
    one-time `token` (enforcing actor ownership with 403 and expiration/reuse
    with 410) and applying the stored plan without fetching SIAS again.
  - `POST /v1/sias/sync-now` remains as the one-shot compatibility path.
  - **In-memory preview store limitation**: Pending preview plans are held in
    an in-memory `Map` (`backend/src/modules/sias/sync/preview-store.js`) with
    a 10-minute TTL and a cap of 10 entries. This assumes a single Node
    process; tokens do not survive process restarts or scale across multiple
    app instances.

### Scope discovery

SIAS has no bulk subject-load endpoint, so discovering who teaches an app
program requires one pass over the whole roster. That pass is separate and on
demand:

```bash
# Dry run: query every faculty code and print the scoped set
node scripts/sias-scope.js --period 26-1

# Store the set; the weekly sync then queries only these codes
node scripts/sias-scope.js --period 26-1 --apply
```

- The result is stored in `SiasSyncConfig.scopeCodes` with `scopePeriod`.
- The weekly sync uses the stored set only when the period matches. Otherwise it
  falls back to the department filter and reports `scopeSource: "department"`.
- Run it when the term changes, not weekly. For `26-1` it finds 86 instructors
  and 271 CCS-section rows.
- Placeholder codes that do not exist fail and are listed; they are not stored.

### Instructor identity

The code is the instructor's **SIAS username** (for example `AZZLER`), not a
number this app invents. It is the same value the SIAS subject-load request
takes as `instructor`. Set **Admin → Users → SIAS code** only for a name that a
run reports as unmatched or ambiguous.

Faculty whose SIAS department is empty (the service account is one) are queried
only when a saved `siasInstructorCode` says so, or when the name matches exactly
one such faculty row. This avoids importing unrelated staff. Ambiguous names are
reported, never guessed.

### First sign-in

On a new Better Auth user, `runInstructorSync` resolves the faculty row by saved
code, unique full name, then unique first+last name, and fetches only that
instructor's load. It connects the user to the rosters of courses that are
already placed. It writes no placements, class components, other instructors'
links, or full-sync status. A course that is not placed yet is skipped; the next
full sync seats it.

## 3. Local SIAS mock

Do not hammer the real API while developing. Capture the response shapes once,
then run the mock:

```bash
cd backend
node scripts/capture-sias-fixtures.js --period 26-1 --instructor PRIANES
node scripts/mock-sias.js --port 5099

# In another terminal, point the backend at the mock:
SIAS_API_BASE_URL=http://127.0.0.1:5099 node server.js
```

Fixtures go to `backend/.sias-fixtures/` (gitignored, may contain staff names).
Without fixtures the mock uses synthetic data with the same shapes. For full
CCS coverage, add a `subject-loads.json` fixture with the normalized rows keyed
by instructor code:

```json
{ "byInstructor": { "PRIANES": [ { "subjectCode": "IT 4113", "lectureHours": 0, "laboratoryHours": 3 } ] } }
```

The mock serves those rows from `/api/subject-load/` before falling back to
synthetic data. The raw endpoint still uses `subject-load.<CODE>.json`. The mock
covers login, account, faculties, raw and normalized subject-load, courses,
sections, departments, academic year, and student curriculum. See
`SIAS_API_SHAPES.md` for the field shapes.

The RPA path fetches the **normalized** `/api/subject-load/` response. Its rows
carry `subjectCode`, `subjectName`, `subjectUnits`, `sectionCode`, `classCode`,
`classSize`, `lectureHours`, `laboratoryHours`, `classDuration`, `lectureUnits`,
`laboratoryUnits`, `loadUnits`, and `classSchedules[]`. Course units come from
the subject, never the load; LEC/LAB contact hours (not units) fill
`ClassComponent` when all sections agree. Normalized rows omit instructor
identity, so the sync stamps the queried faculty code and roster name before
matching.

This worktree's `backend/.env` points at `http://127.0.0.1:5099` with the dummy
user/password `mock`. That means the app makes no real SIAS calls. To capture
fresh shapes once, temporarily point `SIAS_API_BASE_URL` and the `SIAS_API_*`
credentials at the real service, run `capture:sias`, then switch `.env` back to
the mock.

Environment (backend only, never `NEXT_PUBLIC_*`):

```dotenv
SIAS_API_BASE_URL="https://sias.erza-scarlet.com"
SIAS_API_USERNAME=""
SIAS_API_PASSWORD=""
SIAS_API_TYPE="admin"
SIAS_DEPARTMENT="CCS"
SIAS_LEVEL="college"
SIAS_API_TIMEOUT_MS=20000
```

## 4. What the codebase actually has

| Concern | Current state |
| --- | --- |
| Course placement | `ProgramCourse` (`programId`, `courseId`, `yearLevel[]`, `semester`), unique on `(programId, courseId)` |
| Instructor roster | `ProgramCourse.instructors` many-to-many; no academic year or semester |
| Active term | `SystemSettings.academicYear` (`YYYY-YYYY`) and `SystemSettings.semester` (`1st Semester`, `2nd Semester`, `Summer`) |
| Syllabus term | `Syllabus.academicYear` + `Syllabus.semester` |
| Instructor course list | `findCoursesAsLookup` filters only by `ProgramCourse.instructors` |
| Syllabus authorization | `isAssignedToSyllabus` reads the live placement roster, then the syllabus snapshot |
| Import authorization | `syllabus-import.service` checks the placement roster for instructors |
| SIAS identity | `User.siasInstructorCode`, `Courses.siasCourseCode`, backend-only credentials |

## 5. What the API exposes

Base URL in the collection: `https://sias.erza-scarlet.com`.
Reachability from this machine: `GET /api/test` returns `401 {"error":"No access token provided."}`.
The production domain `cspc-sam.agatech.dev` only serves this app: `/api/*`
unknown paths return the app's `{"error":"Unauthorized"}`. No SIAS route was
found there, and `rpa/sias/api/automation.agatech.dev` answer `525` (no origin).

Relevant calls:

| Call | Use |
| --- | --- |
| `POST /api/login/` `{ type: "admin", username, password }` | Returns `accessToken`; 30-minute sliding expiry |
| `GET /api/faculties/` | Resolve SIAS instructor codes to names/emails |
| `GET /api/academic-year/` | Active period code (`26-1`) |
| `GET /api/subject-load/?period=25-1&level=college&instructor=AZZLER` | The per-period teaching load; this is the roster source |
| `GET /api/class-schedules/?period=25-1&class=D0447` | Section/time/room detail, optional for display |
| `GET /api/courses/`, `GET /api/sections/` | Program and section catalogs |
| `POST /api/plot-schedule/`, `DELETE /api/delete-schedule/` | Write schedule operations; out of scope |

The collection has **no response examples**. Request shapes are known; response
field names are not. A parser cannot be written honestly from this file alone;
`capture-sias-fixtures.js` and `SIAS_API_SHAPES.md` record the observed shapes.

### Student curriculum data in SIAS

SIAS exposes no program-plan catalog endpoint. The only student curriculum
response is:

```http
GET /api/student-curriculum/?student=25102697
```

It returns one student's record with grades, not a catalog. The raw form,
`/api/student-curriculum/raw?student=<id>`, returns one student's curriculum
with `PreReqs`, which are incomplete (BSIT 2019 had `PreReqs` on only 1 of 57
subjects) and expose no co-requisite field. Prerequisites and co-requisites
therefore remain manual placement data on `ProgramCourse`; the sync does not import them.
They survive a sync only for courses that remain in the program plan; if a
course is removed as no longer offered, its manual requisites and description
are removed with the placement.

The SIAS **PDF** export is portrait and clips the table at the Schedule column,
and it omits `Inst Code` and `Instructor Name`, so it cannot identify instructors.

### Course-load history

Every sync writes the final load to `course_load_snapshot`:

- One row per `(periodCode, programId, courseId)`; program and course names are
  frozen so a later rename or catalog deletion cannot rewrite a past term.
- Instructors include linked app users **and** SIAS names that have no app
  account. The live roster still links users only.
- A full run replaces the term's rows for the programs it covers. A partial run
  only replaces the rows it saw, so a failed instructor fetch cannot erase the
  rest of the term.
- `GET /api/v1/course-load-history` reads it (PC scoped to their program; admin
  and dean staff see all). The admin Courses Load page and the PC Courses page
  each expose it through a "Current load / past term" filter in the existing
  toolbar; there is no separate history page.

History starts with the deploy that adds the table. Earlier terms were never
stored by this app, so they need a separate backfill from SIAS.

### Elective slots

SIAS names only the slot (`ELECT 1B` → `Elective 1`); no endpoint exposes the
specific professional elective. The student-curriculum endpoint is per student
and the BSIT 2019 curriculum does not contain those slots at all, so the sync
cannot derive the real course. The chair supplies it.

- `GET /api/v1/program-plans/:id/electives` returns the active term's mappings;
  `PUT` upserts `{ siasCode, courseId }` (a null `courseId` clears it).
- A mapping is one row per `(programId, periodCode, siasCode)` in
  `elective_mapping`, so changing the elective next term does not rewrite this
  term.
- The sync rewrites the row to the mapped course before placement and roster
  planning. The catalog and class components keep the slot's own values, so the
  mapped course never inherits SIAS slot units or hours.
- Snapshots store the mapped course code and title because capture reads the
  final placement. Manual descriptions and requisites live on the mapped
  course's placement; the generic slot's placeholder values are not copied.
- Unmapped slots stay `Elective 1` / `Elective 2`. Saving a mapping swaps the
  generic placement for the mapped course immediately (same year level,
  semester, and roster), so the course load and syllabus picker use the real
  course without waiting. The next sync reconciles the placement; a complete
  run also removes any stale generic row.
- A generic elective slot is not a syllabus target. The create-syllabus list
  disables it until the chair maps it, and the API rejects a draft for a
  generic slot. Map the slot first, then create the syllabus for the real
  course.
- The PC Courses page exposes **Map Electives** next to **Edit Course Load**;
  the dialog lists generic electives in the plan plus any existing mapping, so
  a mapped slot can still be changed or cleared after the swap removed the
  generic placement. **New Course** and **Edit Course** also carry an
  **Elective Slot** selector that saves the same mapping after the course is
  saved; on the admin catalog, choose a program filter first so the sheet knows
  which program's slots to offer. The course picker reads the program catalog,
  so a course that lost its placement stays selectable; a brand-new course is
  added through **New Course**, which creates the membership.

### Program catalog membership

A placement is the current term's offering; catalog membership is longer lived.
`program_course_catalog` stores `(programId, courseId)` and is backfilled from
`program_course` when the migration runs.

- The sync upserts a membership row for every placement it writes. Deleting a
  stale placement does not remove it.
- Program-plan writes and **New Course** add membership too, so a manual add
  survives the next sync. **New Course** creates catalog membership: a chair's
  program is preselected, an admin picks one, and the course appears as
  `Not placed`. Turn on **Add placement** to write a placement in the same step;
  otherwise place it later with Edit Course Load or a mapping when it is offered.
- If the exact code and title already exist, **New Course** attaches that
  existing course to the selected program instead of creating a duplicate. It
  adds membership and, when requested, a placement for that program only; the
  course record, its units/classes, and other programs' placements stay
  untouched. An existing placement in the target program is left unchanged.
- If the code exists with a different title, **New Course** is rejected with
  409. Editing a course to use another course's code is rejected too. Codes are
  compared trimmed and case-insensitively.
- Saving an elective mapping upserts the mapped course, so it appears in the
  catalog before the next sync.
- The PC Courses page and its add/mapping pickers scope to membership, so a
  course stays selectable after its placement is removed. A brand-new course
  is added through **New Course**, whose required program entry creates the
  membership. The current load, rosters, and snapshots still read placements
  only; SIAS remains authoritative.

## 6. Validation

- Done: unit tests for the client, normalizer, course/placement/component
  planner, roster matching (code, name, first+last, ambiguity), add-only full
  sync, unmatched reporting, scoped sign-in, manual roster set, elective slot
  mapping (program scope, term code, mapped-course placement/snapshot), and
  catalog membership (program scoping and sync upsert).
- Done on the clone: adding a placement created membership; removing the
  placement left the course searchable in the program catalog (32 rows while
  present, back to 31 after the test membership was cleaned up).
- Done on the clone: the PC dialog lists `ELECT 1B`/`ELECT 2B`, saves and
  clears a mapping, and the API returns the same term code the sync writes.
  A full sync was not rerun after the mapping test.
- Done: a mock full sync against the clone with `writeStatus: false` (87
  instructors queried, zero failures) plus a scoped sign-in run; no live SIAS
  calls were made.
- Pending: authorization regression for import and syllabus editing with the
  new roster links on the clone.
- Prod smoke: run the Courses-page sync for the active period, verify the
  instructor's course list and one syllabus draft, then rerun for idempotency.
- Rollback: disable the env flag. SIAS never removes a link, so reverting only
  stops new links; manually clear a roster through the existing assign dialog
  if needed.

### Signatory profile

Instructors and Program Chairs complete a one-time profile before authoring
syllabi. Accounts start with `profileCompletedAt` null; the role layouts open a
blocking dialog over the current page until they save a position and optional
credentials. The same dialog is reopened from the user menu to edit them.

- `title` is the position or academic rank (for example `Assistant Professor
  IV`). It feeds the designation line under a prepared-by signature. The form
  offers the DBM-CHED JC No. 3, s. 2022 ranks (Instructor I-III, Assistant
  Professor I-IV, Associate Professor I-V, Professor I-VI, College/University
  Professor) plus an `Other` option with a free-text field.
- `credentials` is stored as a plain space-separated list (for example
  `MIT PhD`). The renderer appends it with commas, producing
  `JOSE P. LAUREL, MIT, PhD`.
- Name and email come from the Google account and are not editable.
- Admin and dean-staff accounts are exempt because they do not author the
  prepared-by signature.
- Existing users with a null completion timestamp are prompted on their next
  visit. Syllabi authored before the profile was set keep their stored
  signatory text; new drafts use the profile.

## 7. Remaining inputs

1. **Credentials**: `SIAS_API_USERNAME` and `SIAS_API_PASSWORD` in the
   production backend environment. The Postman collection has an empty
   password.
2. **Response samples**: use `capture:sias` for one instructor. The Postman file
   has no response bodies, so the readers in `normalize.js` are based on the
   request contract and common key spellings. Compare the captured
   `faculties.json` and `subject-load.<CODE>.json` with the report.
3. **Production route**: `https://sias.erza-scarlet.com` returns the expected
   `401` without a token. Confirm it is the endpoint the production deployment
   should call.

## 8. Delivery state

1. Done: schema, mapping fields, add-only roster links, and the placement roster
   fallback.
2. Done: SIAS client, normalizer, planners, sync card, scope discovery, mock,
   shape capture, and the admin identity field.
3. Done: the placement roster is the sole authority for the instructor picker,
   syllabus authorization, and import authorization.
4. Pending: captured live responses and a production Courses-page sync.
