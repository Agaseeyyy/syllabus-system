# SIAS RPA Architecture Plan

Status: implemented on `feature/sias-course-assignment-rpa` (schema, SIAS sync, API, frontend, docs). This
document records the architecture, the review findings, the decisions taken on
2026-11-26/27, the design, and the rollout phases. Not pushed or merged.

> Course-roster update (2026-11-27): SIAS now writes `ProgramCourse.instructors`
> directly. The superseded term/section table and its resolver, plus the whole
> legacy CLI/preview path, were dropped; the migration backfills the standing
> rosters first. There is no replacement term table. Old syllabi remain
> self-contained in `Syllabus.contents`.

## 1. Original architectural idea

1. Subject loads are the source for course creation.
   - Every subject in a load has a code, title, and units.
   - These overlap with the fields entered manually in the app.
   - Automate course creation when a course is missing.
2. Place courses directly in each program plan.
   - `ProgramCourse` is the single placement row (`programId`, `courseId`);
     the versioned `Curriculum` entity has been removed.
   - A full sync replaces the plan for every program it covers: courses that
     are no longer offered are removed, and placement ids for retained courses
     are preserved.
   - Programs with no rows in the run are left untouched.
   - A partial run (failed instructor fetch or ambiguous course code) never
     deletes. It upserts what it saw and keeps the existing rows.
   - Course codes differ between programs, so distinct courses are acceptable
     even when the title is similar.
3. Manual edits are the fallback.
   - Manual catalog edits set `manualOverride`; SIAS skips those courses unless
     an admin forces an overwrite.
   - The program plan is SIAS-owned whenever the sync succeeds. Manual plan
     edits are used only when RPA is unavailable.
   - Sync runs on a schedule; manual sync is secondary.
4. Faculty list is cached in the database.
   - Fetch the SIAS faculty list once, then loop the CCS faculty codes for
     loads.
   - Store faculty data so it can be reused by onboarding and signatories.
   - Matching Google OAuth names to SIAS names gives middle initials.
5. Onboarding/signatories are later work.
   - First signup wizard matches the Google name to a cached SIAS faculty row.
   - Signatories can then show extensions (MIT, PhD, DIT) and ranks
     (Instructor 1, Assistant Professor, etc.).
6. Frontend stays simple.
   - Remove the earlier SIAS sync dialog.
   - Add only a small sync status/run surface.
   - Most work is backend schema and sync job work.

## 2. Decisions taken

1. `SiasFaculty` is a new cache table. It is not a replacement for `User`.
   It holds SIAS faculty rows that do not have app accounts yet.
2. The scheduled job syncs **all CCS** programs, not one PC's program.
3. The overwrite-manual-courses option is **per run**, not a persistent
   global setting.
4. Prerequisites and co-requisites are required data. They stay.
   They are **not imported by the RPA sync**. The sync creates courses and
   adds instructors to course rosters only; PCs/admins maintain requisites on
   the program-plan placement. The UI says so explicitly.
5. Historical syllabi are always kept byte-for-byte in `Syllabus.contents`.
6. Production has duplicate course codes. Do **not** add a unique constraint
   on `courseCode` or a normalized code key. `Courses.id` remains the unique
   identity; matching must handle duplicates and report ambiguity.
7. Default schedule is weekly, Sunday 02:00 Asia/Manila. A schedule editor is
   deferred; only the default and a manual run are needed now.
8. The database used for this work was cloned from the existing clone:
   `sias_migration_test` → `sias_rpa_arch_20261126`.
9. "Sync now" is available on the Courses page to both Program Chairs and
   admins, not admins only.
10. A forced overwrite sets `manualOverride = false`, so the course resumes
    SIAS management.
11. The forced-overwrite checkbox is admin-only. Program Chairs can run the
    normal sync.

## 3. Findings that constrain the design

### 3.1 Subject loads

- There is no `/subjects/` endpoint.
- `/api/courses/` returns degree programs, not subjects.
- The only course metadata source is the subject-load payload:
  - raw: `list`, `sectionDict`, `subjectDict`, `instDict` (legacy CLI/replay)
  - normalized: array of `{ subjectCode, subjectName, subjectUnits,
    sectionCode, classCode, classSize, lectureHours, laboratoryHours,
    classDuration, lectureUnits, laboratoryUnits, loadUnits,
    classSchedules[] }` — used by the RPA path
- Raw row fields:
  - 0 class code, 1 section id, 2 subject id, 4 units × 100
  - 11 schedule, 12 component, 13 room, 18 class size, 19 instructor id
- Fields the app can fill:
  - `Courses`: code, title, units
  - `ClassComponent`: LECTURE/LAB contact hours from `lectureHours` and
    `laboratoryHours` (not units), when all sections agree
  - `ProgramCourse.instructors`: the standing program roster; SIAS adds
    matched instructors to it without removing manual assignments
- Fields the app cannot fill from a load:
  - program plan/placements
  - prerequisites/corequisites
  - syllabus content/template/status
  - class size, room, component as separate columns
  - Normalized rows do not carry instructor identity; the sync stamps the
    queried faculty code and roster name onto each row.
- The load only contains subjects actually offered to the fetched instructors,
  so a course sync is not a complete catalog.

### 3.2 Prerequisites and co-requisites

- Subject loads do **not** carry requisites.
- SIAS exposes only a per-student `subjectPrerequisite`:
  - It includes PII, grades, and attempt history.
  - It is incomplete. The BSIT 2019 record had `PreReqs` on only 1 of 57
    subjects.
  - No co-requisite field exists in any tested endpoint.
- Decision: **remove requisite import from the implementation.**
  - `ProgramCourse.prerequisites` and `ProgramCourse.corequisites`
    remain the source of truth and stay manually maintained.
  - SIAS-created courses start with none. The PC can fill or edit them.
  - The sync report and UI must state that requisites are not included.
  - Requisites live on `ProgramCourse`, so no versioned curriculum is needed.

### 3.3 Program plans

- SIAS exposes no program-plan catalog. The app serves its plans at `/v1/program-plans`.
- `/api/student-curriculum/?student=` is a student record with grades, not a
  prospectus catalog.
- The 2019/2022/2023 prospectuses show:
  - the same title can have different codes by program
    (`CCIT 101` / `CCIS 101` / `CCCS 101`)
  - courses can be re-coded between programs
    (`IT 224` → `IT 115`, `ITEC 221` → `ITEC 3121`)
  - codes do not reliably encode year level
    (`CCIT 101`, `CCIT 104`, `CCIT 106` span different years)
- Course codes are not unique in production. The same code can appear on more
  than one course row. That is acceptable because `Courses.id` is the identity.
- SIAS sync owns the placement mirror. A full run replaces `ProgramCourse` for
  every program it covers; retained rows keep their id, roster, requisites and
  description, while rows for courses no longer offered are deleted. Programs
  absent from the run are untouched.
- If RPA is unavailable, the program-plan editor is the manual fallback. The
  next successful full sync replaces that program's plan.

### 3.4 SIAS faculty data

- `/api/faculties/` returns 1,521 rows, of which 100 are `CCS`.
- Fields: `facultyId`, `facultyCode`, `facultyName`, `departmentCode`,
  `departmentName`.
- There is no email, rank, or extension in the SIAS row.
- Some real faculty rows, including the service account, have an empty
  `departmentCode`.
- `User.email` is required and unique, so inserting all 1,521 faculty into
  `User` would require fake emails. A separate cache table is safer.

### 3.5 Database state

- Worktree DB was cloned for this work:
  - source: `sias_migration_test`
  - new: `sias_rpa_arch_20261126`
  - counts: 11 users, 100 courses, 43 program-course placements, 24 roster links,
    185 syllabi (all with `programId`), 4 programs
- Worktree `.env` points at the new clone.
- SIAS calls use the local mock at `http://127.0.0.1:5099`.

## 4. Recommended architecture

### 4.1 `SiasFaculty` cache, not 1,521 `User` rows

Yes, `SiasFaculty` is a new table. It is a pure cache of the SIAS faculty list.
It stores no link to an app user and does not participate in authentication.

```prisma
model SiasFaculty {
  id             String   @id @default(cuid())
  siasFacultyId  String   @unique
  code           String
  name           String
  departmentCode String?
  departmentName String?
  lastSyncedAt   DateTime
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  @@index([code])
  @@index([departmentCode])
  @@map("sias_faculty")
}
```

- `siasFacultyId` is the upsert key.
- `code` is indexed but not unique. If SIAS ever has duplicate codes, the sync
  reports them instead of picking one.
- There is no `userId`, no relation, and no back-relation on `User`. A signed-in
  user is matched to an instructor at sync time by `User.siasInstructorCode`,
  then by unique normalized full name, then by unique first+last name for
  Google accounts without a middle name. Nothing is linked or stored.
- Keep `User.siasInstructorCode` as the saved SIAS code on an account.
- The cache holds all 1,521 faculty so onboarding can find any of them.
- The load sync queries CCS faculty plus empty-department faculty that a
  signed-in user matches by saved code, unique full name, or unique first+last
  name. This is a run-time lookup, not a stored link.
- No onboarding step writes into the cache, and no auth accounts are created
  for the roster.

### 4.2 Course sync with manual override

Add only the state needed for override handling. Do not add a unique code
constraint and do not change existing course fields.

```prisma
model Courses {
  // existing fields, including:
  //   courseCode String
  //   title      String
  //   units      Int
  //   siasCourseCode String?
  manualOverride Boolean  @default(true)
  siasSyncedAt   DateTime?
}
```

- `manualOverride` defaults to `true`, so every existing and every manually
  created course is protected by default.
- SIAS-created courses set `manualOverride = false`.
- A manual edit to any SIAS-owned course field (code, title, units, class
  components) sets `manualOverride = true`. Placement edits, including
  prerequisites and co-requisites, do not; SIAS does not provide those fields.
- `siasSyncedAt` records the last SIAS write, or `null` for a purely manual
  course.
- `siasCourseCode` already exists and is reused as an explicit alias when the
  SIAS code differs from the app's `courseCode`.

#### Matching an incoming SIAS subject

Normalize the code (uppercase, collapse whitespace) and the title (collapse
whitespace, compare case-insensitively).

1. If exactly one course has `siasCourseCode` equal to the SIAS code, use it.
   If more than one does, report `ambiguous` and stop.
2. Else if exactly one course has `courseCode` equal to the SIAS code, use it.
3. Else if more than one course has that code, look for exactly one with the
   same normalized title. Use that one.
4. Else report `ambiguous` with the candidate course ids. Do not create,
   update, or merge anything.
5. Else create a new course.

This handles the production duplicate-code case without a unique constraint.

#### Write rules

| Matched course | `manualOverride` | Run flag `overwriteManualCourses` | Action |
| --- | --- | --- | --- |
| none | — | — | create as SIAS-managed |
| yes | false | either | update title/units when changed |
| yes | true | false | skip and report `skippedManual` |
| yes | true | true | update title/units, then resume SIAS management |

- "Resume SIAS management" means `manualOverride = false` after a forced
  overwrite. That matches Google-style sync: an explicit force adopts the
  remote value and future remote changes apply. If the desired behavior is a
  one-time repair that keeps manual control, keep `manualOverride = true`
  instead. This is the only remaining behavioral choice.
- Never update `courseCode` automatically. A different SIAS code is a different
  course, even when the title is similar.
- Never delete a course because it is absent from a load.
- Report `created`, `updated`, `skippedManual`, `unchanged`, `ambiguousCourses`, `placementsCreated`, `placementsUpdated`, `placementsUnchanged`, `placementsRemoved`, and `placementsSkipped`.
- A forced overwrite only touches `title` and `units`. The placement mirror is
  owned by the full sync; it preserves requisites and rosters on retained rows
  and deletes rows for courses no longer offered.

#### Source-of-truth priority

- SIAS is the primary source for course code, title, units, and the instructors
  added to course rosters.
- Manual course creation and edits are **fallback/backfill**:
  - subjects missing from the current SIAS load,
  - corrections when SIAS data is wrong,
  - long-term operation if the RPA integration is removed.
- The app must remain usable without SIAS. Manual course CRUD and manual
  assignments stay.
- This clone DB starts with existing courses managed
  (`manualOverride = false`), per the 2026-11-27 decision. Manual create, or
  an edit to a SIAS-owned course field, sets `manualOverride = true`.
  Placement-only edits, including prerequisites and co-requisites, do not. A
  production migration can revisit protection before the first real sync.
- A manual edit is an exception, not the primary workflow. The sync skips and
  reports it.

### 4.3 Course roster sync

- There is no term/section assignment table. The app is course-level: SIAS
  instructors are added to `ProgramCourse.instructors`, the same roster the
  manual assign dialog edits.
- Program and year still come from the section string (`BSIT 4B`), but only to
  find the course's placement in that program. The roster has no term column.
- Instructor mapping order (at run time, nothing stored):
  1. exactly one `User.siasInstructorCode` match
  2. exactly one normalized full `User.name` match
  3. exactly one first+last match, for Google accounts without a middle name
  4. otherwise report `unmatched` (`ambiguous_name` for duplicate names)
- Only instructors matching an app user are linked. Faculty without a matching
  account still contribute courses from their loads and are reported as
  unmatched. No placeholder users are created.
- Links are add-only (`connect`). SIAS never removes a manual instructor and
  never clears rosters for courses absent from this run.
- If a course has no placement yet, the full sync creates it first; a scoped
  sign-in skips that course and the full sync places it later.
- LEC/LAB contact hours populate `ClassComponent` when every section of a
  managed course agrees; disagreeing hours are reported as
  `classComponentConflict` and are not written.
- The sync writes only the placement's `yearLevel` and `semester`. It does not
  write prerequisites, co-requisites, or descriptions.
- Prerequisites and co-requisites are maintained manually on `ProgramCourse`. The
  load sync never invents them.
- Old syllabi are not rewritten. `Syllabus.contents` remains the historical
  snapshot that view/export paths read.

### 4.4 Sync job and rate limiting

Add a separate config model rather than overloading the Koha `SyncConfig`:

```prisma
model SiasSyncConfig {
  id               String   @id @default("default")
  enabled          Boolean  @default(false)
  cronExpression   String   @default("0 2 * * 0")
  timezone         String   @default("Asia/Manila")
  department       String   @default("CCS")
  level            String   @default("college")
  lastRunAt        DateTime?
  lastStatus       String?
  lastStats        Json?
  lastFacultySyncAt DateTime?
  updatedAt        DateTime @updatedAt

  @@map("sias_sync_config")
}
```

- Default: weekly, Sunday 02:00 Asia/Manila.
- The job stays disabled until the first reviewed run. The schedule editor is
  deferred.
- Register with the same scheduler pattern as book sync.
- A manual "Sync now" is available but never runs on page load.
- Sync flow:
  1. Refresh the `SiasFaculty` cache with one `/faculties/` call.
  2. Codes = CCS faculty + empty-department faculty matched to a signed-in user
     by saved `siasInstructorCode`, unique full name, or unique first+last
     name; this is a run-time lookup, not a link.
  3. Fetch normalized loads with concurrency 3 and retries/backoff.
  4. Build the subject catalog from normalized rows (`subjectCode`,
     `subjectName`, `subjectUnits`); raw `subjectDict` is legacy-only.
  5. Upsert courses with the matching and override rules above.
  6. Upsert `ProgramCourse` placements: program and year from the section code,
     semester from `SystemSettings`. Only `yearLevel` and `semester` are
     written on the placement row; prerequisites, co-requisites, and descriptions are
     untouched.
  7. Upsert consistent LEC/LAB `ClassComponent` rows for managed courses.
  8. Add matched instructors to the placement rosters with add-only `connect`.
  9. Store stats, `lastRunAt`, `lastStatus`, and an audit entry.
- A partial run never removes roster links; it only reports failed fetches.
- No change detection exists in SIAS. A scheduled full scan is the only
  option. The faculty cache avoids repeat `/faculties/` calls, not the
  100 per-instructor load calls.

### 4.5 Program-plan placement retention

The versioned `Curriculum` entity has been removed. `ProgramCourse` is the only
placement row; all 267 former curriculum references were migrated across
syllabus, AI, dashboard, repository, notifications and courses.

- The sync writes only `ProgramCourse.yearLevel` and `.semester` for
  placements. It never writes prerequisites, co-requisites, or descriptions.
  Instructor rosters are changed by add-only `connect`, never by `set`.
- Placement program and year come from the section code; semester comes from
  `SystemSettings` and must match the SIAS period.
- Placements are keyed by `programId|courseId`. A course can be placed in several
  programs; no primary version is selected or guessed.
- There are no SIAS assignment rows; the instructor is a link on the placement
  roster (`ProgramCourse.instructors`).
- Existing programs, placements, prerequisites, co-requisites and syllabi
  remain intact. `Syllabus.contents` is never rewritten.
- Course creation and roster sync work without a prospectus import.
- Prerequisites and co-requisites remain manual. The RPA sync does not import
  them.
- No student-curriculum import, no source-student lookup, and no prospectus
  parsing. The PC fills or edits requisites directly on the program-plan placement.

### 4.6 First sign-in roster sync

- A Better Auth `user.create` hook runs a scoped SIAS sync for the new user.
- The scoped run resolves `SiasFaculty` by saved code, unique full name, then
  unique first+last name.
- It fetches only that instructor's load and connects that user to the rosters
  of courses that are already placed. It does not write placements, class
  components, other instructors' links, or the full-sync status.
- The weekly/manual full sync remains the reconciler for everything else.
- No claim table and no placeholder user are needed.

### 4.7 Onboarding and signatories (later)

- On first Google signup, normalize the Google name and search `SiasFaculty`.
- Unique match: show the SIAS name (with middle initial) and ask the user to
  confirm an extension/rank. No row is linked: the RPA sync already matches the
  signed-in account by saved SIAS code, unique full name, or unique first+last
  name.
- Multiple matches: show a picker; the account's name or code still decides
  assignment matching at run time.
- No match: manual fallback.
- Add `User.nameExtension` and `User.facultyRank` later.
- SIAS does not provide rank or extension; these must be admin-maintained.
- The faculty cache can hold those fields later without changing auth.

### 4.8 Term scope discovery

- SIAS has no bulk subject-load endpoint; `instructor` is required. Discovery
  therefore queries every unique faculty code once.
- The result is stored in `SiasSyncConfig.scopeCodes`, with
  `scopePeriod` and `scopeDiscoveredAt`.
- The weekly sync queries `scopeCodes` plus accounts linked by code or unique
  name when `scopePeriod` matches the active period.
- A period mismatch falls back to the department filter and reports
  `scopeSource: "department"`. It never silently narrows the run.
- Run discovery when the term changes:

  ```bash
  node scripts/sias-scope.js --period 26-1 --apply
  ```

  It is a dry run without `--apply`.
- Codes with spaces are real in some cases (`SIR IAN`, `MAM DESA`) and must not
  be filtered. Placeholder codes that do not exist fail and are reported.
- For `26-1` the scope is 86 instructors and 271 rows. The other ~1,435 codes
  are queried only during discovery, not weekly.

## 5. Frontend changes

- Remove the existing `SiasSyncDialog` and its Courses-page "Sync from SIAS"
  button.
- Add one simple card on the existing Courses page. No modal and no preview
  panel.
  - last run time and status
  - summary counts: faculty cached, instructors queried, courses created,
    roster links added, unmatched instructors, ambiguous courses
  - "Sync now" button
  - "Overwrite manual course edits for this run" checkbox
  - next scheduled run (read-only for now)
  - notice: "Courses and course instructor rosters only. Prerequisites and
    co-requisites are not synced."
- The schedule editor is deferred.
- Course form:
  - show a small `Manual` / `SIAS` badge derived from
    `manualOverride` and `siasSyncedAt`
  - no per-course switch in this phase
  - notice: "Prerequisites and co-requisites are managed on the program plan.
    SIAS sync does not fill them."
- Program plan page:
  - no source-student lookup
  - show a small notice: "Prerequisites and co-requisites are not synced.
    Maintain them here."
- Both Program Chairs and admins see and can use "Sync now" on Courses.
  The normal run is available to both.
- The "Overwrite manual course edits for this run" checkbox is admin-only by
  default, because one PC would overwrite curated courses across all CCS
  programs. If PCs should also force overwrites, that is a separate decision.

### 5.1 Implementation status (2026-11-27)

Phase 1 is implemented on `feature/sias-course-assignment-rpa`.

| Piece | Status |
| --- | --- |
| `SiasFaculty` cache + migration | Done |
| `SiasSyncConfig` + weekly job | Done, disabled by default |
| `Courses.manualOverride/siasSyncedAt` | Done; all 100 clone courses managed |
| All-CCS course sync with duplicate matching | Done |
| Add-only course roster sync without a term table | Done |
| `GET /v1/sias/status`, `POST /v1/sias/sync-now` | Done |
| Courses-page sync card | Done |
| Requisite import | Removed from implementation |
| Prerequisites/co-requisites | Manual only |

Validated against the local mock:

- SIAS suite: 81/81 pass.
- Full backend suite: 48 pre-existing failures unrelated to SIAS; no SIAS
  failures.
- Clone sync: 87 instructors queried against the mock, with roster stats
  (`rosterLinks`, `rosterLinksAdded`, `rostersUpdated`) in the final report.
- Clone state after the migration: 100 managed courses, 1,521 cached faculty;
  the old term rows became add-only roster links. There are no stored
  faculty-to-user links.
- The sync reads its period from SIAS (`/academic-year`, e.g. `26-1`), then
  checks `SystemSettings.academicYear` and `SystemSettings.semester`. A
  mismatch fails the run before any write, so roster links are never added
  from a load for a different term than the app's active one.

Remaining operational notes:

- The scheduled job is disabled until reviewed.
- The clone DB migration was baselined because it was previously pushed, not
  migrated. Production needs a normal migration plan.
- No real SIAS calls were made during implementation.

## 6. Rollout plan

### Phase 1 — RPA foundation

Priority: the RPA path comes first. Manual course creation and editing stay as
the fallback; do not build new manual bulk/import UI.

1. Add `SiasFaculty`, `SiasSyncConfig`, and
   `Courses.manualOverride/siasSyncedAt`.
2. Backfill `SiasFaculty` from `/faculties/` as a pure roster. Match signed-in
   users by `User.siasInstructorCode`, unique full name, then unique first+last
   name, at run time.
3. Set every existing course to `manualOverride = false` (managed) on the
   clone DB. Manual create/edit sets `manualOverride = true`.
4. Implement course upsert with duplicate-aware matching and per-run override.
5. Implement add-only roster sync without a term table.
6. Add the scheduled job and a manual run.
7. Remove the old dialog; add the simple Courses-page card.
8. Test against the local mock, including duplicate-code and ambiguous-course
   cases.

### Phase 2 — Program-plan placement

1. Placements are keyed by `programId|courseId` with no version choice.
2. Courses and syllabus creation filter by `programId`.
3. Program-plan placements hold prerequisites, placements and rosters.
4. SIAS writes only course fields, placement semester/year and add-only rosters.
5. Prerequisites and co-requisites stay manual with a "not synced" notice.
6. Automatic import stays out of scope until SIAS exposes complete requisites.

### Phase 3 — Curriculum versioning removal (completed)

1. Requisites, rosters and placements now live on `ProgramCourse`.
2. The `Curriculum` / `CurriculumCourse` tables and all references were removed.
3. `Syllabus.programId` replaced `Syllabus.curriculumId`.
4. Historical `Syllabus.contents` is unchanged.

### Phase 4 — Onboarding/signatories

1. Match Google users to the cached SIAS roster by code or unique name; do not
   store a link.
2. Add extension/rank fields.
3. Use them on signatories.

## 7. Risks

- 100 per-instructor calls per run; slow or partial runs.
- No change detection; scheduled full scans are required.
- The faculty list has many empty departments; empty-department faculty whose
  code is saved on a `User` must be included in the load loop.
- Production has duplicate course codes. Ambiguous matches must be reported,
  never guessed.
- Course codes can change between programs; a new code creates a new course by design.
- Subject loads do not carry prerequisites or co-requisites. They are not
  imported by the sync and must be maintained manually. New SIAS courses start
  without them.
- The removed `Curriculum` model had 267 references; all were migrated to `ProgramCourse`.
- Faculty cache contains staff names; access control and retention matter.
- Faculty without a matching app account cannot be added to a course roster.
  Their courses are still created.

## 8. Open questions

1. No blocking question remains: prerequisites and co-requisites live on the
   program-plan placement.
