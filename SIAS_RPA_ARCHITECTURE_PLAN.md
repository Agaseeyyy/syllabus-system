# SIAS RPA Architecture Plan

Status: proposed, not implemented. This document records the user's proposed
architecture, the review findings, the recommended design, and the rollout
phases.

## 1. Original architectural idea

1. Subject loads are the source for course creation.
   - Every subject in a load has a code, title, and units.
   - These overlap with the fields entered manually in the app.
   - Automate course creation when a course is missing.
2. Remove curriculum reliance.
   - Course codes differ between curricula/programs, so distinct courses are
     acceptable even when the title is similar.
   - Curriculum should be deprecated eventually.
3. Manual edits win.
   - If a PC/admin edits a course manually, later SIAS syncs skip it.
   - A toggle can force SIAS to overwrite manual edits.
   - Sync can run on a schedule; manual sync is secondary.
4. Faculty list is cached in the database.
   - Fetch the SIAS faculty list, then loop the CCS faculty codes for loads.
   - Store faculty data so it can be reused by onboarding and signatories.
   - Matching Google OAuth names to SIAS names gives middle initials.
5. Onboarding/signatories are later work.
   - First signup wizard matches the Google name to a cached SIAS faculty row.
   - Signatories can then show extensions (MIT, PhD, DIT) and ranks
     (Instructor 1, Assistant Professor, etc.).
6. Frontend stays simple.
   - Remove the earlier SIAS sync dialog.
   - Add only a small sync settings/status surface.
   - Most work is backend schema and sync job work.

## 2. Findings that constrain the design

### Subject loads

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

### Curriculum

- No curriculum catalog endpoint exists.
- `/api/student-curriculum/?student=` is a student record with grades, not a
  prospectus catalog.
- The 2019/2022/2023 prospectuses show:
  - same title can have different codes by program
    (`CCIT 101` / `CCIS 101` / `CCCS 101`)
  - courses can be re-coded between curriculum versions
    (`IT 224` → `IT 115`, `ITEC 221` → `ITEC 3121`)
  - codes do not reliably encode year level
    (`CCIT 101`, `CCIT 104`, `CCIT 106` span different years)
- The user accepts multiple course rows for different codes. That is valid if
  course code is the identity and codes are never reused for different
  metadata.

### Database state

- Worktree DB was cloned for this work:
  - source: `sias_migration_test`
  - new: `sias_rpa_arch_20261126`
  - counts: 11 users, 100 courses, 5 assignments, 6 curricula
- Worktree `.env` points at the new clone.
- SIAS calls use the local mock at `http://127.0.0.1:5099`.

## 3. Recommended architecture

### 3.1 Keep a faculty cache, do not create 1,521 User rows

The SIAS faculty endpoint has no email. `User.email` is required and unique, so
upserting all 1,521 faculty into `User` would require placeholder emails and
would pollute auth, notifications, and role lists.

Use a separate cache table:

```prisma
model SiasFaculty {
  id             String   @id @default(cuid())
  siasFacultyId  String   @unique
  code           String   @unique
  name           String
  departmentCode String?
  departmentName String?
  lastSyncedAt   DateTime
  userId         String?  @unique
  user           User?    @relation(fields: [userId], references: [id], onDelete: SetNull)
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  @@index([departmentCode])
  @@map("sias_faculty")
}
```

- Add the back-relation on `User`.
- Keep `User.siasInstructorCode` for compatibility and backfill the link by code.
- The cache can hold all faculty; the sync loops only CCS plus linked
  empty-department faculty.
- The cache supports onboarding later without touching auth users.
- Future fields (last name, first name, middle name, extension, rank) can be
  added here or on `User` later.

### 3.2 Course sync with manual override

Add fields to `Courses`:

```prisma
enum CourseSource {
  MANUAL
  SIAS
}

model Courses {
  // existing fields...
  codeKey        String       @unique
  source         CourseSource @default(MANUAL)
  manualOverride Boolean      @default(false)
  siasSyncedAt   DateTime?
}
```

- `codeKey` is the normalized code (`normalizeCode`). The clone has no duplicate
  code keys; production must be checked before adding the unique index.
- Migration default: all existing courses become `source = MANUAL` and
  `manualOverride = true`, protecting curated data.
- SIAS-created courses: `source = SIAS`, `manualOverride = false`.
- Manual create/edit: `source = MANUAL`, `manualOverride = true`.
- Sync behavior:

| Existing course | manualOverride | overwriteManualCourses | Action |
| --- | --- | --- | --- |
| missing | — | — | create as SIAS |
| present | false | false | update title/units if changed |
| present | true | false | skip, report `skippedManual` |
| present | true | true | update, keep `manualOverride = true` |
| present | false | true | update |

- Never delete a course because it is absent from a load.
- Report `created`, `updated`, `skippedManual`, `unchanged`.
- Expose a per-course "Let SIAS update this course" switch that clears
  `manualOverride`, and a global "Overwrite manual course edits" setting.

### 3.3 Teaching assignment sync without curriculum

- Keep `TeachingAssignment` as the term-scoped source of truth.
- `curriculumId` stays null.
- Program/year come from the section string (`BSIT 4B`).
- Instructor mapping order:
  1. `SiasFaculty.userId`
  2. `User.siasInstructorCode`
  3. unique normalized name
  4. report `unmatched`
- `schedule` can be enriched from the raw row:
  `{ raw, room, component }`; parsing day/start/end is optional.
- Class size and lecture/lab hours are not stored today; leave them out or add
  columns later.

### 3.4 Sync job and rate limiting

Add a separate config model rather than overloading the Koha `SyncConfig`:

```prisma
model SiasSyncConfig {
  id                    String   @id @default("default")
  enabled               Boolean  @default(false)
  cronExpression        String   @default("0 2 * * 0")
  timezone              String   @default("Asia/Manila")
  department            String   @default("CCS")
  level                 String   @default("college")
  overwriteManualCourses Boolean @default(false)
  lastRunAt             DateTime?
  lastStatus            String?
  lastStats             Json?
  updatedAt             DateTime @updatedAt

  @@map("sias_sync_config")
}
```

- Default: weekly, Sunday 02:00 Asia/Manila, disabled until reviewed.
- Register with the same scheduler pattern as book sync.
- Manual "Sync now" is available but not on page load.
- Sync flow:
  1. Refresh faculty cache if empty or older than the chosen TTL.
  2. Codes = CCS faculty + linked empty-department faculty.
  3. Fetch loads with concurrency 3 and retries/backoff.
  4. Build the subject catalog from all successful loads.
  5. Upsert courses with override rules.
  6. Upsert teaching assignments.
  7. Store stats and audit entry.
- If any instructor fetch fails, do not delete stale assignments.
- No change detection exists in SIAS; scheduled full scans are the only option.
  The cache avoids repeat `/faculties/` calls, not the per-instructor load calls.

### 3.5 Curriculum deprecation

Do not drop curriculum in the first implementation. There are 267 references
across syllabus, AI, dashboard, repository, notifications, and courses.

Phases:

1. **Decouple**: SIAS sync no longer reads or writes curriculum; `curriculumId`
   stays null; course creation and assignments work without it.
2. **Stop requiring it**: remove curriculum filters/requirements from Courses
   and syllabus creation; keep the data and nullable columns.
3. **Deprecate**: mark tables/columns deprecated; stop all reads/writes.
4. **Drop**: only after a backup and a full reference audit.

Prerequisites need a home before phase 3. Options:
- move to `Courses.prerequisites`
- keep a minimal placement table
- drop prerequisites

### 3.6 Onboarding and signatories (later)

- On first Google signup, normalize the Google name and search `SiasFaculty`.
- Unique match: show the SIAS name (with middle initial), ask the user to
  confirm, then link.
- Multiple matches: show a picker.
- No match: manual fallback.
- Add `User.nameExtension` and `User.facultyRank` later.
- SIAS does not provide rank or extension; these must be admin-maintained.

## 4. Frontend changes

- Remove `SiasSyncDialog` and the Courses-page "Sync from SIAS" button.
- Add one simple admin/settings surface:
  - enabled switch
  - schedule
  - last run / next run / stats
  - "Sync now"
  - "Overwrite manual course edits" switch
  - faculty cache count and last refresh
- Course form:
  - show `Manual` / `SIAS` source
  - per-course "Let SIAS update this course" switch
- No modal flow.

## 5. Rollout plan

### Phase 1 — RPA foundation

1. Add `SiasFaculty`, `SiasSyncConfig`, `Courses.codeKey/source/manualOverride`.
2. Backfill `codeKey`; set existing courses to manual/override.
3. Faculty cache sync.
4. Course upsert with override rules.
5. Assignment sync without curriculum.
6. Scheduled job + manual run.
7. Remove the old dialog; add the settings surface.
8. Tests against the mock.

### Phase 2 — Curriculum decoupling

1. Audit all curriculum references.
2. Remove curriculum filters from Courses.
3. Make syllabus curriculum optional/ignored.
4. Stop any curriculum writes.

### Phase 3 — Curriculum deprecation

1. Backup.
2. Drop deprecated tables/columns after confirming zero reads.
3. Keep historical syllabus data intact.

### Phase 4 — Onboarding/signatories

1. Link Google users to `SiasFaculty`.
2. Add extension/rank fields.
3. Use them on signatories.

## 6. Risks

- 100 per-instructor calls per run; slow or partial runs.
- No change detection; scheduled full scans are required.
- Faculty list has 723 empty departments; linked empty-department faculty must be
  included.
- Course codes can change between curricula; override/reporting is required.
- Production may have duplicate normalized course codes.
- Curriculum has 267 references; dropping it early will break syllabus flows.
- Faculty cache contains staff names; access control and retention matter.

## 7. Open questions

1. Faculty cache table vs User rows: recommend `SiasFaculty`.
2. Sync ownership: system/admin job for all CCS, or PC-triggered program scope?
3. Manual override granularity: per course (recommended) or per field?
4. Prerequisites: move to `Courses`, keep minimal placements, or drop?
5. Keep historical curricula/syllabi? Recommend yes.
6. Default schedule: weekly Sunday 02:00, or another cadence?
7. Course code uniqueness in production: confirm no reused codes.
8. Who can trigger "Sync now" and toggle overwrite: admin only, or PC too?
