# SIAS API response shapes

Captured from `https://sias.erza-scarlet.com` on 2026-11-26 (period `26-1`).
Use these shapes with `backend/scripts/mock-sias.js`; do not call the real API
for routine development.

## Authentication

```http
POST /api/login/
Content-Type: application/json

{ "type": "admin", "username": "...", "password": "..." }
```

```json
{ "accessToken": "<token>" }
```

Send `Authorization: Bearer <token>` on every other call. `/api/test` returns
`401 { "error": "No access token provided." }` without one.

## Faculty list

```http
GET /api/faculties/
```

```json
[
  {
    "facultyId": "33",
    "facultyCode": "LORCA",
    "facultyName": "Lorca, John Ryan B.",
    "departmentCode": "CCS",
    "departmentName": "College of Computer Studies"
  }
]
```

1,521 rows; 100 are `CCS`. Some real faculty rows (including the service
account) have `departmentCode: ""`.

## Subject load, raw

```http
GET /api/subject-load/raw?period=26-1&level=college&department=CCS&instructor=LORCA
```

The raw response is the legacy SIAS shape:

```json
{
  "list": [
    ["D0142", "76", "2081", "", "300", "200", "200", "100", "200", "300", "200", "1-3 pm F", "", "AB4-R005", "", "0", "0", "0", "33", "10"]
  ],
  "sectionDict": { "76": "BSIT 3B" },
  "subjectDict": {
    "2081": { "Code": "CCIT 106", "Name": "Application Development and Emerging Technologies" }
  },
  "instDict": { "10": { "Code": "MAM ANNA", "Name": "Romulo, Anna Loretta C." } }
}
```

Row indices used by the app:

| Index | Meaning |
| --- | --- |
| 0 | class code |
| 1 | section id (`sectionDict` key) |
| 2 | subject id (`subjectDict` key) |
| 4 | units × 100 |
| 11 | schedule |
| 12 | component type |
| 13 | room |
| 18 | class size |
| 19 | instructor id (`instDict` key) |

`instructor` is mandatory. Without it the API returns
`400 { "error": "Instructor parameter is required." }`. An unknown code returns
`400 { "error": "Instructor code X doesn't exist." }`.

## Subject load, normalized

```http
GET /api/subject-load/?period=26-1&level=college&department=CCS&instructor=LORCA
```

```json
[
  {
    "subjectCode": "CCIT 106",
    "subjectName": "Application Development and Emerging Technologies",
    "sectionCode": "BSIT 3B",
    "classCode": "D0142",
    "classSize": "33",
    "classSchedules": [
      { "type": "Lecture", "day": "Friday", "start": "1:00 PM", "end": "3:00 PM", "room": "AB4-R005" }
    ],
    "subjectUnits": "3.00",
    "lectureHours": 2,
    "laboratoryHours": 0,
    "classDuration": 2,
    "lectureUnits": "3.00",
    "laboratoryUnits": "0.00",
    "loadUnits": "5.00"
  }
]
```

Real rows contain `subjectCode`, `subjectName`, `subjectUnits`, `sectionCode`,
`classCode`, `classSize`, `lectureHours`, `laboratoryHours`, `classDuration`,
`lectureUnits`, `laboratoryUnits`, `loadUnits`, and `classSchedules[]` (each with
`type`, `day`, `start`, `end`, `room`).

The RPA sync uses this normalized shape: it supplies the course catalog
(`subjectCode`/`subjectName`/`subjectUnits`) and the LEC/LAB contact hours used
for `ClassComponent`. The raw shape below is legacy/capture-only; it keeps
`subjectDict` for the old CLI and replay path. Normalized rows do not carry
instructor identity, so the sync stamps the queried faculty code and roster
name onto each row before matching.

## Programs (`/courses/`)

`/api/courses/` does not return subjects; it returns degree programs. There is
no `/api/subjects/` endpoint. Subject code, title, and units only appear in the
subject-load payload, so course creation seeds from `subjectDict` plus the load
rows.

```json
[{ "courseId": "78", "courseCode": "AB ELS", "courseName": "Bachelor of Arts in English Language Studies" }]
```

## Sections and departments

```json
[{ "sectionId": "826", "sectionCode": "5BC1 MNE", "sectionName": "5 Batch Cluster 1 MNE" }]
[{ "departmentId": "5", "departmentCode": "BUHI", "departmentName": "BUHI CAMPUS" }]
```

## Academic year

```json
{ "periodCode": "26-1", "periodName": "First Semester, 2026 - 2027" }
```

## Student curriculum

```http
GET /api/student-curriculum/?student=25102697
```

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
(`EN 315, EN 111 A, EN 122 A`). It is omitted when empty.

This is a student record, not a curriculum catalog. It includes the student's
name, grades, and attempt history, so use it only as a reviewed snapshot. The
mock replaces it with a synthetic record unless a local fixture was captured
with `--student`.

No `subjectCorequisite` field has been found in this endpoint, subject loads,
class schedules, or enrolled subjects. Co-requisites are not exposed by the
endpoints captured so far.

The raw form returns the full curriculum for one student:

```http
GET /api/student-curriculum/raw?student=C20100889
```

```json
{
  "Date": 739945,
  "Data": [
    {
      "SubjCode": "NSTP 2(ROTC)",
      "SubjName": "National Service Training Program 2",
      "Units": 300,
      "Year": 1,
      "Term": 2,
      "PreReqs": "NSTP 1(ROTC)",
      "PreRem": 0
    }
  ]
}
```

`Data` contains the full curriculum (BSIT 2019 returned 57 rows across years
1–4), not only completed subjects. There is no bulk `?curriculum=` or
`?program=` parameter; the endpoint requires a student. SIAS prerequisite data
can be incomplete: that BSIT record had `PreReqs` on only 1 of 57 subjects.
The sync does not import this endpoint; prerequisites and co-requisites remain
manual curriculum data.
