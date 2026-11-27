# SIAS RPA Integration — Course Assignment per Semester

Status: implemented through the CLI + fallback resolver. Live SIAS parsing is
validated against the fixed RPA API (`26-1`, instructor-scoped).
Branch: `feature/sias-course-assignment-rpa` (worktree `syllabus-system-rpa`).
Base: `532f563d` (same commit as production).

> Phase 1 update (2026-11-27): the Program Chair dialog described below was
> replaced by the all-CCS Courses-page sync card. The authoritative design is
> `SIAS_RPA_ARCHITECTURE_PLAN.md`. The CLI, capture, and legacy upload paths
> remain available.

Decisions accepted:

- Pull SIAS subject loads into the app. No schedule writes.
- Live sync reads the SIAS faculty list, keeps department `CCS`, and queries one
  load per faculty code. The legacy UI capture remains a fallback.
- First surface is a CLI run on the production host; Program Chairs run the same
  sync from the **Courses** page, not a separate SIAS page.
- SIAS instructor identity prefers `User.siasInstructorCode`; when it is empty,
  a department-missing faculty row is matched by unique full name, then by
  unique first+last name for Google accounts without a middle name.
- SIAS exposes no curriculum catalog. `GET /api/student-curriculum/?student=`
  is per student and includes grades, so it is not a safe catalog import.
- A local mock API (`backend/scripts/mock-sias.js`) replays captured shapes so
  development does not hammer SIAS.

## 1. Problem

The app stores one instructor roster per curriculum placement
(`curriculum_course.instructors`). That roster has no term dimension. Teaching
load in SIAS is per academic period (`25-1`, `25-2`), so the app currently
approximates the current term by the curriculum's recommended semester and by
manual roster edits.

The goal is a term-scoped teaching assignment sourced from SIAS subject loads,
without destroying the curriculum roster and without making the app depend on a
synchronous call to SIAS while a user is waiting.

### Implemented in this branch

| Piece | File |
| --- | --- |
| SIAS client, token cache, 401 retry | `backend/src/modules/sias/client.js` |
| Period/faculty/subject readers | `backend/src/modules/sias/normalize.js` |
| Pure mapping planner | `backend/src/modules/sias/planner.js` |
| Dry-run/apply sync service | `backend/src/modules/sias/sync.service.js` |
| Term-authority fallback resolver | `backend/src/modules/sias/assignment-resolver.js` |
| CLI | `backend/scripts/sias-sync.js` |
| PC sync dialog on Courses | `frontend/src/modules/courses/components/sias-sync-dialog.tsx` |
| Local mock API | `backend/scripts/mock-sias.js` |
| Shape capture | `backend/scripts/capture-sias-fixtures.js`, `SIAS_API_SHAPES.md` |
| Schema + migration | `TeachingAssignment`, `User.siasInstructorCode`, `Courses.siasCourseCode` |
| Admin identity field (optional) | `PATCH /api/v1/users/:id/sias-code`, Users table |

Run it from `backend/`:

```bash
# First step on the production host: capture the contract without touching the database
node scripts/sias-sync.js --period 25-1 --instructor AZZLER --capture ./sias-capture --capture-only

# Contract capture and a one-instructor dry-run
node scripts/sias-sync.js --period 25-1 --instructor AZZLER --capture ./sias-capture

# Batch dry-run for a known list of instructors (one request each)
node scripts/sias-sync.js --period 26-1 --codes AZZLER,PRIANES

# A CCS dry-run: filter the faculty list by department, one call per CCS code
node scripts/sias-sync.js --period 26-1 --program BSIT

# Re-run the parser on the captured files without SIAS credentials
node scripts/sias-sync.js --period 25-1 --instructor AZZLER --replay ./sias-capture

# Apply only after the dry-run report is clean
node scripts/sias-sync.js --period 25-1 --all --apply
```

### Scope discovery

The full sync normally queries one instructor code at a time. SIAS has no bulk
subject-load endpoint, so discovering who teaches an app program requires one
pass over the whole roster. That pass is separate and on demand:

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

### Getting the instructor code

The code is the instructor's **SIAS username** (for example `AZZLER`), not a
number this app invents. It is the same value the SIAS subject-load request
takes as `instructor`.

```bash
# Show the signed-in SIAS account, the faculty list, and the account's classes
node scripts/sias-sync.js --discover --period 25-1
```

- If `/faculties/` returns data, the account can see the whole roster. A
  program-scoped sync matches program instructors to this list by name, so you
  normally do not copy codes. Set **Admin → Users → SIAS code** only for a name
  that the preview reports as unmatched or ambiguous.
- If `/faculties/` returns `403`, the account is instructor-level. It cannot
  read other instructors' subject loads.
- `/api/user-account/` still returns the signed-in account's own username, so
  `--discover` shows at least that code.

### If you only have a Program Chair / instructor SIAS account

A Program Chair's SIAS login is usually an instructor account (`type: "inst"`),
not the admin account the collection's `Admin | Subject Load` endpoint expects.
That account can sync **its own** class list without any admin access:

```bash
SIAS_API_TYPE=inst node scripts/sias-sync.js --period 25-1 --self --capture ./sias-capture
```

`--self` uses `/api/class-list`, never calls `/api/faculties/`, and stamps the
account's username and name onto each row. It is an instructor-scoped run, so it
never deletes another instructor's rows.

A program-wide sync still needs an admin or service SIAS account, because
`/subject-load/` is the admin endpoint. If the Program Chair account can open
the Subject Load screen in SIAS, its credentials are admin-level; test with
`--discover` and look for a populated faculty list. If it cannot, either obtain
an admin/service account for the sync, or let each instructor run `--self`.

The sync also matches an unambiguous instructor **name** from the subject-load
row when no code is mapped. Ambiguous names are reported, never guessed.

`--apply` refuses an empty snapshot, a snapshot with zero matched assignments,
or a partial parse with unrecognized rows, so a read failure cannot clear the
term. `--force` overrides the partial-parse guard after the capture is reviewed.
A full run deletes only stale `source = SIAS` rows for the same period;
`MANUAL` rows and other periods are untouched. An instructor-scoped run never
deletes. `--capture` files can contain staff names; sanitize them before
sharing.

### Fallback: legacy UI capture

The fixed REST API now returns real per-instructor loads. It has **no
department-wide list**: `/api/subject-load/` requires `instructor` and returns
`400 Instructor parameter is required.` without it. Batch runs therefore send
one request per mapped code. If a deployment still returns an empty REST list,
the SIAS web UI's legacy `/cspc/sias/instload` response remains a replayable
fallback:

```bash
# subject-load.json = the /instload response body (required)
# faculties.json    = optional; derived from instDict when absent
node scripts/sias-sync.js --replay ./sias-legacy-capture --period 26-1

# Seed missing courses from the same payload's subjectDict
node scripts/sias-sync.js --replay ./sias-legacy-capture --period 26-1 --create-courses --apply
```

`--replay` auto-detects the legacy shape and expands its positional rows with
the three dictionaries. Rows without an instructor are unassigned placeholders
and are skipped; an assigned row that cannot resolve is reported as
unrecognized and blocks `--apply` unless forced. `faculties.json` is optional
because `instDict` already lists every instructor in the department.

`--create-courses` creates only subjects missing from the app catalog. A course
matches when its `courseCode` or `siasCourseCode` has the same normalized code.
The subject metadata comes from the load payload: `subjectDict` supplies the
code and title, and the row supplies units. SIAS has no `/subjects/` endpoint;
`/courses/` returns degree programs, so this is the only course source. It
covers subjects that appear in the fetched loads; unassigned subjects that no
instructor teaches this term are not visible. The dry-run reports the counts;
`--apply` performs the inserts. Existing courses are left untouched.

### Program Chair UI

There is no separate SIAS page. Program Chairs open **Program Chair → Courses**
and click **Sync from SIAS**. **Live from SIAS** is the default: the backend
signs in with its service account, reads the SIAS faculty list, keeps department
`CCS`, and queries each CCS faculty load once. Rows are then scoped to the PC's
program before planning. No SIAS credentials or files leave the browser.
**Upload a capture** stays available for the legacy fallback.

Faculty rows whose SIAS department is empty (the service account is one) are
added only when a saved `siasInstructorCode` says so, or when the name matches
exactly one such faculty row. This avoids importing unrelated staff.

The import is PC-owned: administrators cannot run it, and only rows whose
section matches the PC's assigned program are planned. Preview lists failed
fetches, unmatched instructor codes, unmatched subjects, and placement gaps,
with links to Faculty and Curricula. Apply is blocked while any instructor fetch
fails or any row is unrecognized. A program-scoped apply never deletes rows
outside its snapshot. The dialog calls the same `runSiasSync` service as the CLI
and records the PC on the audit entry.

The CLI equivalent for a program-scoped live run is:

```bash
node scripts/sias-sync.js --period 26-1 --program BSIT --create-courses
```

### Local SIAS mock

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

The scheduled/manual RPA path (`rpa-sync.service.js`) fetches the **normalized**
`/api/subject-load/` response. Its rows carry `subjectCode`, `subjectName`,
`subjectUnits`, `sectionCode`, `classCode`, `classSize`, `lectureHours`,
`laboratoryHours`, `classDuration`, `lectureUnits`, `laboratoryUnits`,
`loadUnits`, and `classSchedules[]`. The course catalog comes from those rows,
and LEC/LAB contact hours (not units) fill `ClassComponent` when all sections
agree. The sync also seats each offered course in its program's primary
`CurriculumCourse`, using the section's year and the settings semester. It
never writes prerequisites, co-requisites, descriptions, or rosters.
On first sign-in, a Better Auth `user.create` hook runs the same planner for
that instructor only: one load fetch and their assignments, no placements or
class-component writes and no full-sync status.
Normalized rows omit instructor identity, so the sync stamps the queried
faculty code and roster name before matching. The raw endpoint with
`subjectDict` remains the legacy CLI/replay/capture path only; the old
`runSiasSync` service and `--replay` flow are unchanged.

This worktree's `backend/.env` points at `http://127.0.0.1:5099` with the dummy
user/password `mock`. That means the app and CLI make no real SIAS calls. To
capture fresh shapes once, temporarily point `SIAS_API_BASE_URL` and the
`SIAS_API_*` credentials at the real service, run `capture:sias`, then switch
`.env` back to the mock.

### Curriculum data in SIAS

There is no curriculum catalog endpoint. I checked these against the real API:

```text
/curriculum/            /curriculums/          /curricula/
/curriculum-list/       /program-curriculum/   /curriculum-programs/
/curriculum-courses/    /curriculum-subjects/  /course-curriculum/
/courses-curriculum/    /academic-curriculum/  /catalog/
/course-catalog/        /subject-catalog/      /subjects/
/classes/               /programs/             /curriculum/1/
```

All return `404`. The Postman collection also has no curriculum catalog call,
and `/api/courses/` returns the 50 degree programs, not a curriculum.

The only curriculum response is:

```http
GET /api/student-curriculum/?student=25102697
```

It returns one student's record:

```json
{
  "studentId": "25102697",
  "studentName": "Paguio, Noel",
  "studentCurriculum": "MIT 2023",
  "studentCourseName": "Master In Information Technology",
  "curriculumSegments": [
    {
      "curriculumLevel": "First Year",
      "curriculumSemester": "First Semester",
      "curriculumSubjects": [
        {
          "subjectCode": "MITCP7212",
          "subjectName": "Capstone 2",
          "subjectUnits": "3.00",
          "subjectPrerequisite": "MITCP7111",
          "studentRemark": "",
          "studentGrades": []
        }
      ]
    }
  ]
}
```

`subjectPrerequisite` is free text and may list several codes
(`EN 315, EN 111 A, EN 122 A`). It is omitted when empty. No
`subjectCorequisite` field has been found in this response, subject loads, class
schedules, or enrolled subjects.

It has no curriculum ID and includes the student's grades. It is a student
record, not a catalog, so the sync does not import it. The raw form,
`/api/student-curriculum/raw?student=<id>`, returns the full curriculum for
that student (BSIT 2019 returned 57 rows across years 1–4), including
`PreReqs`. There is no bulk curriculum endpoint. The data can be incomplete:
that BSIT record had `PreReqs` on only 1 of 57 subjects, and no co-requisite
field is exposed. Prerequisites and co-requisites therefore remain manual
curriculum data; the sync does not import them. The UI must say so.

### Why not the official SIAS PDF?

The SIAS **PDF** export is portrait and clips the table at the Schedule column.
The `Inst Code` and `Instructor Name` columns are not in the PDF, so it cannot
create instructor assignments. It can seed courses and sections, but the live
subject-load API (or the legacy `/instload` replay) remains the assignment
source.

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

## 2. What the codebase actually has

| Concern | Current state |
| --- | --- |
| Course placement | `CurriculumCourse` (`curriculumId`, `courseId`, `yearLevel[]`, `semester`), unique on `(curriculumId, courseId)` |
| Instructor roster | `CurriculumCourse.instructors` many-to-many; no academic year or semester |
| Active term | `SystemSettings.academicYear` (`YYYY-YYYY`) and `SystemSettings.semester` (`1st Semester`, `2nd Semester`, `Summer`) |
| Syllabus term | `Syllabus.academicYear` + `Syllabus.semester` |
| Instructor course list | `findCoursesAsLookup` filters only by `CurriculumCourse.instructors` |
| Syllabus authorization | `isAssignedToSyllabus` reads the live placement roster, then the syllabus snapshot |
| Import authorization | `syllabus-import.service` checks the placement roster for instructors |
| SIAS identity | No SIAS instructor code, subject code alias, credentials, or client anywhere in the repo or the current prod `.env` |

## 3. What the collection exposes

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
| `GET /api/subject-load/?period=25-1&level=college&department=CCS&instructor=AZZLER` | The per-period teaching load; this is the assignment source |
| `GET /api/class-schedules/?period=25-1&class=D0447` | Section/time/room detail, optional for display |
| `GET /api/courses/`, `GET /api/sections/` | Subject and section catalogs |
| `POST /api/plot-schedule/`, `DELETE /api/delete-schedule/` | Write schedule operations; out of scope for a pull-only first phase |

The collection has **no response examples**. Request shapes are known; response
field names are not. A parser cannot be written honestly from this file alone.

## 4. Recommended design — pull subject loads into a term-scoped assignment

### 4.1 Data model (additive)

```prisma
enum TeachingAssignmentSource {
  SIAS
  MANUAL
}

model TeachingAssignment {
  id           String                   @id @default(cuid())
  courseId     String
  instructorId String
  academicYear String                   // "2025-2026"
  semester     String                   // "1st Semester"
  periodCode   String?                  // SIAS "25-1", kept for traceability
  source       TeachingAssignmentSource @default(SIAS)
  sections     Json                     @default("[]") // [{ classCode, section, schedule }]
  syncedAt     DateTime?
  createdAt    DateTime                 @default(now())
  updatedAt    DateTime                 @updatedAt

  course       Courses @relation(fields: [courseId], references: [id], onDelete: Cascade)
  instructor   User    @relation(fields: [instructorId], references: [id], onDelete: Cascade)

  @@unique([courseId, instructorId, academicYear, semester])
  @@index([instructorId, academicYear, semester])
  @@index([academicYear, semester])
  @@map("teaching_assignment")
}
```

Mapping fields (both nullable, admin-maintained):

- `User.siasInstructorCode String? @unique`
- `Courses.siasCourseCode String?` (only needed when SIAS subject codes differ
  from app course codes; the sync reports unmatched rows either way)

Rationale:

- One row per course, instructor, and term is enough for "can this teacher see
  and author this course this term". Sections and schedules are evidence, not
  identity.
- `periodCode` preserves the exact SIAS period even if the term mapping changes.
- The term-scoped table is additive. Existing curriculum rosters keep working.

### 4.2 Sync flow

1. Authenticate with `POST /api/login/`, cache the token in memory with the
   30-minute sliding expiry, retry once on `401`.
2. Fetch `GET /api/faculties/` and resolve SIAS codes to app users:
   - exact `User.siasInstructorCode`, then
   - unambiguous normalized full-name match, then
   - unambiguous first+last match for Google accounts without a middle name,
     then
   - report as unmatched. Never guess between duplicates.
   For a program-scoped run, the same faculty list fills in missing user codes
   by unique name before any subject-load request. These are run-time matches;
   nothing is written to `User` or to the `SiasFaculty` roster cache (which
   stores no user link).
3. Fetch subject loads for the target period. SIAS has no department-wide
   subject-load query; send one request per resolved instructor code with a
   concurrency cap of three.
4. Normalize each row to `{ instructorCode, subjectCode, section, classCode, schedule }`.
5. Resolve `subjectCode` to `Courses` by exact code, then `siasCourseCode`,
   then normalized code (`ELECT 2B` vs `ELECT-2B`). Report unmatched subjects.
6. Derive the app term from the period (`25-1` -> `2025-2026` + `1st Semester`;
   `25-2` -> `2nd Semester`). Keep `periodCode` as the source of truth.
7. In a transaction, upsert `source = SIAS` rows for the period. Rows that
   disappeared from SIAS for that period are deleted only when they are
   `source = SIAS`; `MANUAL` rows are never touched.
8. Write an audit entry with counts: created, updated, unchanged, deleted,
   unmatched instructors, unmatched subjects.
9. Dry-run mode performs steps 1–6 and returns the same counts without writing.

Idempotency is required: a second identical run must report zero creates and
zero updates.

### 4.3 Precedence in the app

Term assignments are authoritative **only when the course has any rows for
that term**:

- `findCoursesAsLookup` (the instructor's course picker) uses term assignments
  for the active term; if the term has none, it falls back to the current
  `CurriculumCourse.instructors` behavior.
- `isAssignedToSyllabus` checks `(courseId, instructorId, syllabus.academicYear,
  syllabus.semester)` in `TeachingAssignment` first, then falls back to the
  placement roster.
- The syllabus import check uses the same resolver.
- Program Chairs keep the existing curriculum roster editor. A later slice can
  add a term view and a "seed from SIAS" action; the sync itself does not
  rewrite curriculum rosters.

This makes rollout safe per term and avoids silently locking out instructors in
programs that have not been synced yet.

### 4.4 Access strategy for a prod-only API

The API is reachable from this machine, but credentials and any IP allowlist are
unknown. The lowest-risk access path is:

1. Credentials live only in the backend environment of the deployment that is
   allowed to call SIAS (`SIAS_API_BASE_URL`, `SIAS_API_USERNAME`,
   `SIAS_API_PASSWORD`, `SIAS_API_TYPE=admin`, `SIAS_DEPARTMENT`, `SIAS_LEVEL`).
   No credentials in the frontend, the database, or `NEXT_PUBLIC_*`.
2. The first runnable surface is a CLI script executed on the production host:
   `node backend/scripts/sias-sync.js --period 25-1 --dry-run` then `--apply`.
   This matches the "only available in production" constraint, avoids public
   endpoints and proxy timeouts, and gives a reviewable first run.
3. After the parser and mapping are proven, add an ADMIN-only endpoint and a
   Settings panel that starts a background job and shows progress. Do not run a
   multi-minute sync inside an HTTP request.
4. A sync run outside the allowed environment fails closed with a clear
   configuration error.

If the RPA service is actually an inbound webhook (the bot pushes into the app),
the same table and resolver apply; only the transport changes. That is the
alternative in section 5.

## 5. Alternatives considered

| Option | Verdict |
| --- | --- |
| Pull SIAS subject loads into `TeachingAssignment` | Recommended. Read-only, no schedule writes, fits the data the app needs |
| Inbound webhook from the RPA bot | Viable if the bot already runs; needs an auth scheme and payload contract; no Postman evidence for the inbound shape |
| Push app assignments into SIAS via `plot-schedule` | Not viable yet: the app has no section, day, time, or room data, and the collection only plots whole schedules |
| Reuse `CurriculumCourse.instructors` for the active term | Rejected: overwrites history and makes term rollover destructive |

## 6. Validation plan

- Done: unit tests for the client (login body, token reuse, `401` re-login,
  timeout, error propagation; mocked `fetch`), the normalizer (periods,
  wrappers, sections, subject normalization), the planner (exact/alias/name
  matching, ambiguity, duplicate sections), and the sync service (dry-run,
  create, idempotent second apply, stale deletion, empty-snapshot refusal).
- Done: a full apply against a scratch copy of the production clone, including
  `findCoursesAsLookup` and `resolveTermAssignment` behavior.
- Pending: authorization regression for import and syllabus editing on the
  same scratch copy, once live rows exist for the target term.
- Prod smoke: one instructor dry-run, compare with the SIAS UI, then apply for
  the period; verify the instructor's course list and one syllabus draft; run
  again for idempotency.
- Rollback: disable the env flag, delete `source = SIAS` rows for the affected
  period, and the app returns to the placement roster. The migration is
  additive.

## 7. Remaining inputs

Resolved: pull direction, CLI as the first surface, and per-user
`siasInstructorCode`.

Still required before the first live `--apply`:

1. **Credentials**: `SIAS_API_USERNAME` and `SIAS_API_PASSWORD` in the
   production backend environment. The Postman collection has an empty
   password.
2. **Response samples**: run the CLI with `--capture` for one instructor. The
   Postman file has no response bodies, so the readers in `normalize.js` are
   based on the request contract and common key spellings. Compare the captured
   `faculties.json` and `subject-load.<CODE>.json` with the report before
   applying.
3. **Production route**: `https://sias.erza-scarlet.com` is reachable from this
   machine and returns the expected `401` without a token. Confirm it is the
   endpoint the production deployment should call. No SIAS route was found on
   `cspc-sam.agatech.dev`; that domain currently serves only this app.

## 8. Delivery state

1. Done: schema, mapping fields, resolver helpers, and the placement fallback.
2. Done: SIAS client, normalizer, planner, CLI, and the admin identity field.
3. Done: resolver wired into the instructor picker, syllabus authorization, and
   import authorization, with a course-scoped fallback.
4. Pending: captured live responses, a production dry-run, a one-instructor
   apply, then a full-period apply.
5. Pending: ADMIN Settings panel and a background job, only after the CLI is
   stable.
