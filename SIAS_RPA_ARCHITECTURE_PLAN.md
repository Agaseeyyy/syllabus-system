# SIAS RPA Architecture Plan

Status: proposed, not implemented. This document records the proposed
architecture, the review findings, the decisions taken on 2026-11-26, the
recommended design, and the rollout phases.

## 1. Original architectural idea

1. Subject loads are the source for course creation.
   - Every subject in a load has a code, title, and units.
   - These overlap with the fields entered manually in the app.
   - Automate course creation when a course is missing.
2. Remove curriculum reliance from SIAS.
   - Course codes differ between curricula/programs, so distinct courses are
     acceptable even when the title is similar.
   - Curriculum should be deprecated eventually, but not before prerequisites
     and historical data have a home.
3. Manual edits win.
   - If a PC/admin edits a course manually, later SIAS syncs skip it.
   - A per-run switch can force SIAS to overwrite manual edits.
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
   SIAS exposes prerequisites through `student-curriculum`, but not through
   subject loads, and no co-requisite field has been found yet. Both remain
   manual/curriculum data until a reviewed import or an endpoint is available.
5. Historical curricula and historical syllabi are always kept.
6. Production has duplicate course codes. Do **not** add a unique constraint
   on `courseCode` or a normalized code key. `Courses.id` remains the unique
   identity; matching must handle duplicates and report ambiguity.
7. Default schedule is weekly, Sunday 02:00 Asia/Manila. A schedule editor is
   deferred; only the default and a manual run are needed now.
8. The database used for this work was cloned from the existing clone:
   `sias_migration_test` → `sias_rpa_arch_20261126`.
9. "Sync now" is available on the Courses page to both Program Chairs and
   admins, not admins only. The forced overwrite option is still a separate
   permission decision.

## 3. Findings that constrain the design

### 3.1 Subject loads

- There is no `/subjects/` endpoint.
- `/api/courses/` returns degree programs, not subjects.
- The only course metadata source is the subject-load payload:
  - raw: `list`, `sectionDict`, `subjectDict`, `instDict`
  - normalized: array of `{ subjectCode, subjectName, sectionCode, classCode,
    classSize, classSchedules, subjectUnits, loadUnits }`
- Raw row fields:
  - 0 class code, 1 section id, 2 subject id, 4 units × 100
  - 11 schedule, 12 component, 13 room, 18 class size, 19 instructor id
- Fields the app can fill:
  - `Courses`: code, title, units
  - `TeachingAssignment`: course, instructor, term, program, year, section,
    class code, partial schedule
- Fields the app cannot fill from a load:
  - curriculum/placements
  - prerequisites/corequisites
  - syllabus content/template/status
  - class size, room, component as separate columns
  - lecture/laboratory hours as separate columns
- The load only contains subjects actually offered to the fetched instructors,
  so a course sync is not a complete catalog.

### 3.2 Prerequisites and co-requisites

- Subject loads do **not** carry requisites:
  - `subjectDict` has only `Code`, `Name`, and `Units`.
  - Normalized rows have only `subjectCode`, `subjectName`, `subjectUnits`,
    `loadUnits`, `sectionCode`, `classCode`, `classSize`, and
    `classSchedules`.
  - Raw rows are 20 positions wide. Positions 3 and 14 are empty in every
    captured row, and nothing in the captured response identifies them as
    requisites. They must not be inferred.
  - `/api/class-schedules/` and `/api/enrolled-subjects/` also return no
    requisites.
- Prerequisites **are** exposed by the per-student curriculum endpoint:
  - `GET /api/student-curriculum/?student=<id>` returns
    `curriculumSegments[].curriculumSubjects[].subjectPrerequisite`.
  - Verified examples:
    - BSIT 2019: `NSTP 2(ROTC)` → `NSTP 1(ROTC)`
    - MIT 2023: `Capstone 2` → `MITCP7111`
  - The field is a free-text string and can list several codes, for example
    `EN 315, EN 111 A, EN 122 A`.
- No `subjectCorequisite` field has been found in any tested response.
  Co-requisites may exist in the SIAS database/UI, but the RPA endpoints we
  have do not expose them. Do not assume they are available.
- The raw form, `GET /api/student-curriculum/raw?student=<id>`, returns the
  full curriculum for that student:
  - `Data[]` rows have `SubjCode`, `SubjName`, `Units`, `Year`, `Term`, and
    `PreReqs`.
  - A BSIT 2019 student returned 57 rows across years 1–4, not only completed
    subjects. One representative student per curriculum is enough; there is no
    need to fetch every student.
  - There is still no bulk `?curriculum=` or `?program=` parameter. The
    endpoint requires a student.
- The student-curriculum endpoint is a student record, not a clean catalog:
  - It includes the student's name, grades, and attempt history.
  - It may be incomplete for a student who transferred or has unsettled
    records.
  - SIAS prerequisite data is itself incomplete. The BSIT 2019 student record
    had `PreReqs` on only 1 of 57 subjects. Do not assume the record is
    complete.
  - It is usable as a **reviewed** import source, but the import must report
    its coverage.
- Therefore:
  - `CurriculumCourse.prerequisites` and `CurriculumCourse.corequisites`
    remain the source of truth.
  - SIAS-created courses start with no prerequisites.
  - The RPA source for a curriculum snapshot is one
    `student-curriculum/raw?student=<id>` record per program/curriculum. It
    returns the full curriculum and `PreReqs` in one call. This is not a
    prospectus import.
  - The prospectus PDFs are validation/reference only. They are not the
    production source.
  - If SIAS's `PreReqs` coverage is incomplete, the import reports the gap and
    leaves those fields empty. It does not invent data.
  - Curriculum cannot be dropped until prerequisites and co-requisites have
    another home.

### 3.3 Curriculum

- No curriculum catalog endpoint exists.
- `/api/student-curriculum/?student=` is a student record with grades, not a
  prospectus catalog.
- The 2019/2022/2023 prospectuses show:
  - the same title can have different codes by program
    (`CCIT 101` / `CCIS 101` / `CCCS 101`)
  - courses can be re-coded between curriculum versions
    (`IT 224` → `IT 115`, `ITEC 221` → `ITEC 3121`)
  - codes do not reliably encode year level
    (`CCIT 101`, `CCIT 104`, `CCIT 106` span different years)
- Course codes are not unique in production. The same code can appear on more
  than one course row. That is acceptable because `Courses.id` is the identity.
- SIAS sync must not read or write curriculum. Curriculum stays for
  prerequisites, placements, and historical syllabus records.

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
  - counts: 11 users, 100 courses, 5 assignments, 6 curricula
- Worktree `.env` points at the new clone.
- SIAS calls use the local mock at `http://127.0.0.1:5099`.

## 4. Recommended architecture

### 4.1 `SiasFaculty` cache, not 1,521 `User` rows

Yes, `SiasFaculty` is a new table. It is a cache of the SIAS faculty list and
an optional link to an app user. It does not participate in authentication.

```prisma
model SiasFaculty {
  id             String   @id @default(cuid())
  siasFacultyId  String   @unique
  code           String
  name           String
  departmentCode String?
  departmentName String?
  lastSyncedAt   DateTime
  userId         String?  @unique
  user           User?    @relation(fields: [userId], references: [id], onDelete: SetNull)
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  @@index([code])
  @@index([departmentCode])
  @@map("sias_faculty")
}
```

- Add the back-relation on `User`.
- `siasFacultyId` is the upsert key.
- `code` is indexed but not unique. If SIAS ever has duplicate codes, the sync
  reports them instead of picking one.
- Backfill `userId` from `User.siasInstructorCode` where the code matches
  exactly one faculty row.
- Keep `User.siasInstructorCode` for compatibility.
- The cache holds all 1,521 faculty so onboarding can find any of them.
- The load sync queries only CCS faculty plus empty-department faculty that are
  already linked to a user.
- Linking a user later is a separate onboarding step; it does not create auth
  accounts for everyone.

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
- A manual edit to any course field (code, title, units, class components)
  sets `manualOverride = true`.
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
- Report `created`, `updated`, `skippedManual`, `unchanged`, and `ambiguous`.
- A forced overwrite only touches `title` and `units`. It does not touch
  prerequisites, placements, class components, syllabi, or curriculum links.

### 4.3 Teaching assignment sync without curriculum

- Keep `TeachingAssignment` as the term-scoped source of truth.
- `curriculumId` stays `null`.
- Program and year come from the section string (`BSIT 4B`).
- Instructor mapping order:
  1. `SiasFaculty.userId` for the instructor code
  2. `User.siasInstructorCode`
  3. unique normalized name
  4. report `unmatched`
- Only instructors with a linked app user can receive a `TeachingAssignment`.
  Unlinked faculty still contribute courses from their loads and are reported
  as unmatched. No placeholder users are created.
- `schedule` can be enriched from the raw row:
  `{ raw, room, component }`; parsing day/start/end is optional.
- Class size and lecture/lab hours are not stored today; leave them out or add
  columns later.
- The sync does not write curriculum, prerequisites, or placements.
- Prerequisites can be imported separately from one representative
  `student-curriculum/raw` record per curriculum. The load sync never invents
  them.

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
  2. Codes = CCS faculty + linked empty-department faculty.
  3. Fetch loads with concurrency 3 and retries/backoff.
  4. Build the subject catalog from all successful loads.
  5. Upsert courses with the matching and override rules above.
  6. Upsert teaching assignments for linked instructors.
  7. Store stats, `lastRunAt`, `lastStatus`, and an audit entry.
- If any instructor fetch fails, do not delete stale assignments. The current
  apply guard can keep refusing partial snapshots.
- No change detection exists in SIAS. A scheduled full scan is the only
  option. The faculty cache avoids repeat `/faculties/` calls, not the
  100 per-instructor load calls.

### 4.5 Curriculum retention

Do not drop curriculum in this work. There are 267 references across syllabus,
AI, dashboard, repository, notifications, and courses.

- SIAS sync no longer reads or writes curriculum.
- `curriculumId` stays null on SIAS assignments.
- Existing curricula, placements, prerequisites, co-requisites, and syllabi
  remain intact.
- Course creation and assignment sync work without a curriculum.
- Prerequisites and placements can be imported from one representative
  `student-curriculum/raw` record per curriculum. Co-requisites remain manual
  until SIAS exposes a corequisite field.
- Deprecation is deferred until prerequisites and co-requisites have another
  home and all references are audited.

#### 4.5.1 Curriculum snapshot import (separate from load sync)

The RPA curriculum source is SIAS, not the prospectus.

- Input: one designated `student-curriculum/raw?student=<id>` record per
  program/curriculum. One representative student is enough; do not fetch every
  student.
- Source student selection:
  - Do **not** infer the curriculum from the student ID prefix, admission year,
    or year level. Transferees, shiftees, and delayed records break that.
  - The PC/admin designates one source student per app `Curriculum`.
  - Add nullable fields to `Curriculum`:
    `siasCurriculumName`, `siasSourceStudentId`, `siasLastSyncedAt`,
    `siasCoverage`.
  - `siasCurriculumName` is the exact `studentCurriculum` label from SIAS,
    for example `BSIT 2019 NEW` or `BSIT 2023`.
  - Before import, validate the record's `studentCurriculum` against
    `siasCurriculumName`. A mismatch aborts the import and reports the actual
    label. Never import a student from a different curriculum.
  - Discovery flow: search by name or student ID, show the
    `studentCurriculum` label for each candidate, and let the PC/admin pick the
    matching student. Query only the candidates the user selected; do not scan
    all students.
  - If no source student is configured, skip that curriculum and report it.
- Require the app `Curriculum` record to exist first. Do not auto-create a
  curriculum from a student record.
- Parse each `Data[]` row:
  - `SubjCode` → course code
  - `SubjName` → title
  - `Units` ÷ 100 → units
  - `Year` → year level
  - `Term` → semester
  - `PreReqs` → prerequisites
- Upsert `Curriculum` and `CurriculumCourse` with review. Do not overwrite
  manually edited placements without explicit confirmation.
- Leave `corequisites` null until SIAS exposes a corequisite field.
- Report coverage per curriculum: subjects with `PreReqs` versus total
  subjects. For BSIT 2019, SIAS currently returns 1 of 57, so the import must
  show that gap.
- Never fill missing `PreReqs` from the prospectus automatically. The
  prospectus is a reference for review only.

### 4.6 Onboarding and signatories (later)

- On first Google signup, normalize the Google name and search `SiasFaculty`.
- Unique match: show the SIAS name (with middle initial), ask the user to
  confirm, then link `SiasFaculty.userId`.
- Multiple matches: show a picker.
- No match: manual fallback.
- Add `User.nameExtension` and `User.facultyRank` later.
- SIAS does not provide rank or extension; these must be admin-maintained.
- The faculty cache can hold those fields later without changing auth.

## 5. Frontend changes

- Remove the existing `SiasSyncDialog` and its Courses-page "Sync from SIAS"
  button.
- Add one simple card on the existing Courses page. No modal and no preview
  panel.
  - last run time and status
  - summary counts: faculty cached, instructors queried, courses created,
    assignments synced, unmatched instructors, ambiguous courses
  - "Sync now" button
  - "Overwrite manual course edits for this run" checkbox
  - next scheduled run (read-only for now)
- The schedule editor is deferred.
- Course form:
  - show a small `Manual` / `SIAS` badge derived from
    `manualOverride` and `siasSyncedAt`
  - no per-course switch in this phase
- Curriculum page:
  - add a small "Link SIAS source student" action
  - look up by student ID or name, show `studentCurriculum`,
    `studentCourseName`, subject count, and `PreReqs` coverage
  - confirm only when the label matches the curriculum
  - no bulk student scan
- Both Program Chairs and admins see and can use "Sync now" on Courses.
  The normal run is available to both.
- The "Overwrite manual course edits for this run" checkbox is admin-only by
  default, because one PC would overwrite curated courses across all CCS
  programs. If PCs should also force overwrites, that is a separate decision.

## 6. Rollout plan

### Phase 1 — RPA foundation

1. Add `SiasFaculty`, `SiasSyncConfig`, and
   `Courses.manualOverride/siasSyncedAt`.
2. Backfill `SiasFaculty` from `/faculties/`; link users by
   `User.siasInstructorCode` where the match is unique.
3. Mark every existing course as `manualOverride = true`.
4. Implement course upsert with duplicate-aware matching and per-run override.
5. Implement assignment sync without curriculum.
6. Add the scheduled job and a manual run.
7. Remove the old dialog; add the simple Courses-page card.
8. Test against the local mock, including duplicate-code and ambiguous-course
   cases.

### Phase 2 — Curriculum decoupling

1. Audit all curriculum references.
2. Remove curriculum filters from Courses and syllabus creation where they are
   not needed.
3. Keep curriculum reads for prerequisites, placements, and history.
4. Stop any SIAS curriculum writes.
5. Import a curriculum snapshot from one representative
   `student-curriculum/raw` record per program, with review: code, title,
   units, year, semester, and `PreReqs`. Keep co-requisites manual until a
   source is confirmed.
6. Report `PreReqs` coverage per curriculum. For BSIT 2019, SIAS currently
   populates only 1 of 57 subjects, so the import must show that gap instead
   of claiming completeness.

### Phase 3 — Curriculum deprecation (deferred)

1. Decide where prerequisites and co-requisites live.
2. Backup.
3. Drop deprecated tables/columns only after confirming zero reads.
4. Keep historical syllabus data intact.

### Phase 4 — Onboarding/signatories

1. Link Google users to `SiasFaculty`.
2. Add extension/rank fields.
3. Use them on signatories.

## 7. Risks

- 100 per-instructor calls per run; slow or partial runs.
- No change detection; scheduled full scans are required.
- The faculty list has many empty departments; linked empty-department faculty
  must be included in the load loop.
- Production has duplicate course codes. Ambiguous matches must be reported,
  never guessed.
- Course codes can change between curricula; a new code creates a new course
  by design.
- Subject loads do not carry prerequisites or co-requisites. Prerequisites are
  available only through the per-student curriculum record; co-requisites are
  not exposed at all. New SIAS courses start without them.
- Curriculum has 267 references; dropping it early will break syllabus flows.
- Faculty cache contains staff names; access control and retention matter.
- Unlinked faculty cannot receive teaching assignments until onboarding links
  them. Their courses are still created.

## 8. Open questions

1. `SiasFaculty` cache: confirm the new cache table is acceptable instead of
   creating 1,521 `User` rows with placeholder emails. Recommended: cache.
2. Forced overwrite: after `overwriteManualCourses` runs, should the course
   resume SIAS management (`manualOverride = false`, recommended), or stay
   manual (`manualOverride = true`)?
3. May PCs use the forced-overwrite checkbox, or is it admin-only?
   "Sync now" itself is available to both. Recommended: admin-only overwrite,
   because the run covers all CCS.
4. Where did you see co-requisites in SIAS? The current RPA endpoints expose
   only `subjectPrerequisite`. If SIAS has a co-requisite screen or endpoint,
   point to it and we can capture it.
5. Which student record should be the curriculum template for each program?
   The RPA import needs one representative student per curriculum. Can you
   designate one, or should we select a graduate with a complete record?
6. If curriculum is eventually dropped, where should prerequisites and
   co-requisites live? Options: `Courses` columns, a `CoursePrerequisite`
   table, or a minimal placement table. Not needed for Phase 1.
