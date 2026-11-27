#!/usr/bin/env node
"use strict";

// A local stand-in for the SIAS REST API. It replays saved response shapes so
// development and browser tests do not hammer the real service.
//
//   1. node scripts/capture-sias-fixtures.js --period 26-1 --instructor PRIANES
//   2. node scripts/mock-sias.js --port 5099
//   3. SIAS_API_BASE_URL=http://127.0.0.1:5099 node server.js
//
// Fixtures live in backend/.sias-fixtures (gitignored). Without fixtures the
// server uses small synthetic data with the same shapes. A subject-loads.json
// fixture ({ byInstructor: { CODE: [normalized rows] } }) serves the full CCS
// catalog from the normalized endpoint.

const fs = require("node:fs");
const path = require("node:path");
const express = require("express");

const TOKEN = "mock-sias-token";
const DEFAULT_FIXTURE_DIR = path.resolve(__dirname, "../.sias-fixtures");

function parsePort(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--port") return Number(argv[i + 1]) || 5099;
  }
  return Number(process.env.SIAS_MOCK_PORT) || 5099;
}

function readFixture(dir, name) {
  const file = path.join(dir, `${name}.json`);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function rowsOf(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  for (const key of ["data", "faculties", "rows", "items", "results"]) {
    if (Array.isArray(payload[key])) return payload[key];
  }
  return [];
}

function fixtureRows(dir, name, fallback) {
  const rows = rowsOf(readFixture(dir, name));
  return rows.length > 0 ? rows : fallback;
}

const CCS = {
  departmentCode: "CCS",
  departmentName: "College of Computer Studies",
};

const CAS = {
  departmentCode: "CAS",
  departmentName: "College of Arts and Sciences",
};

const FALLBACK_FACULTIES = [
  { facultyId: "1", facultyCode: "PRIANES", facultyName: "Prianes, Freddie B.", ...CCS },
  { facultyId: "2", facultyCode: "AZZLER", facultyName: "Azzler, Ana", ...CCS },
  { facultyId: "3", facultyCode: "LORCA", facultyName: "Lorca, John Ryan B.", ...CCS },
  ...Array.from({ length: 97 }, (_, index) => ({
    facultyId: String(index + 4),
    facultyCode: `CCST${String(index + 1).padStart(3, "0")}`,
    facultyName: `Test, CCS Faculty ${String(index + 1).padStart(3, "0")}`,
    ...CCS,
  })),
  ...Array.from({ length: 20 }, (_, index) => ({
    facultyId: String(index + 200),
    facultyCode: `CAST${String(index + 1).padStart(3, "0")}`,
    facultyName: `Test, CAS Faculty ${String(index + 1).padStart(3, "0")}`,
    ...CAS,
  })),
];

const TEACHING_CODES = new Set(["PRIANES", "AZZLER", "LORCA"]);

const FALLBACK_PROGRAMS = [
  { courseId: "1", courseCode: "BSIT", courseName: "Bachelor of Science in Information Technology" },
  { courseId: "2", courseCode: "BSCS", courseName: "Bachelor of Science in Computer Science" },
  { courseId: "3", courseCode: "BSIS", courseName: "Bachelor of Science in Information Systems" },
  { courseId: "4", courseCode: "BLIS", courseName: "Bachelor of Library and Information Science" },
  { courseId: "5", courseCode: "MIT", courseName: "Master in Information Technology" },
];

const FALLBACK_SECTIONS = [
  { sectionId: "1", sectionCode: "BSIT 1A", sectionName: "BSIT 1A" },
  { sectionId: "2", sectionCode: "BSCS 1A", sectionName: "BSCS 1A" },
  { sectionId: "3", sectionCode: "BLIS 1A", sectionName: "BLIS 1A" },
];

const FALLBACK_DEPARTMENTS = [
  { departmentId: "1", departmentCode: "CCS", departmentName: "College of Computer Studies" },
  { departmentId: "2", departmentCode: "CAS", departmentName: "College of Arts and Sciences" },
];

const FALLBACK_ACADEMIC_YEAR = {
  periodCode: "26-1",
  periodName: "First Semester, 2026 - 2027",
};

function emptyLoad(faculty) {
  return {
    list: [],
    sectionDict: {},
    subjectDict: {},
    instDict: { [faculty.facultyId]: { Code: faculty.facultyCode, Name: faculty.facultyName } },
  };
}

function syntheticLoad(faculty) {
  if (!TEACHING_CODES.has(faculty.facultyCode)) return emptyLoad(faculty);
  const instId = faculty.facultyId;
  return {
    list: [
      ["D0001", "1", "101", "", "300", "200", "200", "100", "200", "300", "200", "1-3 pm F", "Lecture", "AB4-R005", "", "0", "0", "0", "40", instId],
      ["D0002", "2", "102", "", "300", "300", "0", "300", "0", "300", "300", "2-5 pm T", "Lab", "AB4-OPEN", "", "0", "0", "0", "35", instId],
    ],
    sectionDict: { "1": "BSIT 1A", "2": "BSCS 1A" },
    subjectDict: {
      "101": { Code: "IT 101", Name: "Introduction to Computing", Units: "3.00" },
      "102": { Code: "CCCS 101", Name: "Introduction to Computing", Units: "3.00" },
    },
    instDict: { [instId]: { Code: faculty.facultyCode, Name: faculty.facultyName } },
  };
}

// Real normalized rows carry the course's LEC/LAB split. The raw mock fixture
// does not, so keep explicit values for the fixture subjects. A section's
// component tag is one meeting type, not the course split.
const NORMALIZED_SUBJECTS = {
  "IT 101": {
    lectureHours: 2,
    laboratoryHours: 3,
    lectureUnits: "2.00",
    laboratoryUnits: "1.00",
    loadUnits: "5.00",
  },
  "CCCS 101": {
    lectureHours: 2,
    laboratoryHours: 3,
    lectureUnits: "2.00",
    laboratoryUnits: "1.00",
    loadUnits: "5.00",
  },
};

const DAY_BY_CODE = {
  M: "Monday",
  T: "Tuesday",
  W: "Wednesday",
  TH: "Thursday",
  F: "Friday",
  S: "Saturday",
  SU: "Sunday",
};

// The mock's raw fixture carries a compact "1-3 pm F" schedule. Expand it so
// the normalized response has the same day/start/end/room shape as SIAS.
function clock(value, meridiem) {
  const match = String(value ?? "")
    .trim()
    .match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (!match) return value || null;
  const minutes = match[2] ?? "00";
  const suffix = (match[3] ?? meridiem ?? "").toUpperCase();
  return `${match[1]}:${minutes}${suffix ? ` ${suffix}` : ""}`;
}

function scheduleParts(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return { day: null, start: null, end: null };
  const dayCode = (raw.match(/[A-Za-z]+$/) ?? [null])[0];
  const time = raw.slice(0, raw.length - (dayCode?.length ?? 0)).trim();
  const [start, end] = time.split(/\s*-\s*/);
  const meridiem = (String(end ?? "").match(/am|pm/i) ?? [null])[0];
  return {
    day: DAY_BY_CODE[dayCode?.toUpperCase()] ?? dayCode ?? null,
    start: clock(start, meridiem),
    end: clock(end, meridiem),
  };
}

function normalizeLoad(payload) {
  return (payload.list ?? []).map((row) => {
    const subject = payload.subjectDict?.[row[2]] ?? {};
    const code = String(subject.Code ?? "").trim();
    const component = row[12] ?? null;
    const isLab = String(component).toLowerCase() === "lab";
    const units = row[4] ? Number(row[4]) / 100 : 0;
    const known = NORMALIZED_SUBJECTS[code];
    // Fall back to the component tag only for subjects without a fixture split.
    const lectureHours = known?.lectureHours ?? (isLab ? 0 : units);
    const laboratoryHours = known?.laboratoryHours ?? (isLab ? units : 0);
    const slot = scheduleParts(row[11]);
    return {
      subjectCode: subject.Code ?? null,
      subjectName: subject.Name ?? null,
      sectionCode: payload.sectionDict?.[row[1]] ?? null,
      classCode: row[0] ?? null,
      classSize: row[18] ?? null,
      subjectUnits: subject.Units ?? String(units),
      lectureHours,
      laboratoryHours,
      classDuration: lectureHours + laboratoryHours,
      lectureUnits: known?.lectureUnits ?? (isLab ? "0.00" : String(units)),
      laboratoryUnits: known?.laboratoryUnits ?? (isLab ? String(units) : "0.00"),
      loadUnits: known?.loadUnits ?? String(units),
      classSchedules: [
        {
          type: component,
          ...slot,
          room: row[13] ?? null,
        },
      ],
    };
  });
}

function syntheticStudentCurriculum(studentId) {
  return {
    studentId,
    studentName: "Dela Cruz, Juan",
    studentCurriculum: "BSIT 2023",
    studentCourseName: "Bachelor of Science in Information Technology",
    curriculumSegments: [
      {
        curriculumLevel: "First Year",
        curriculumSemester: "First Semester",
        curriculumSubjects: [
          { subjectCode: "IT 101", subjectName: "Introduction to Computing", subjectUnits: "3.00" },
          { subjectCode: "CS 101", subjectName: "Discrete Mathematics", subjectUnits: "3.00" },
        ],
      },
      {
        curriculumLevel: "First Year",
        curriculumSemester: "Second Semester",
        curriculumSubjects: [
          { subjectCode: "IT 102", subjectName: "Computer Programming 1", subjectUnits: "3.00" },
        ],
      },
    ],
  };
}

function capturedLoadsByCode(fixtureDir) {
  const fixture = readFixture(fixtureDir, "subject-loads");
  const byInstructor = fixture?.byInstructor ?? {};
  return new Map(
    Object.entries(byInstructor).map(([code, rows]) => [
      String(code).trim().toUpperCase(),
      Array.isArray(rows) ? rows : [],
    ]),
  );
}

function createMockSiasApp({ fixtureDir = DEFAULT_FIXTURE_DIR } = {}) {
  const app = express();
  app.use(express.json());

  const faculties = fixtureRows(fixtureDir, "faculties", FALLBACK_FACULTIES);
  const programs = fixtureRows(fixtureDir, "courses", FALLBACK_PROGRAMS);
  const sections = fixtureRows(fixtureDir, "sections", FALLBACK_SECTIONS);
  const departments = fixtureRows(
    fixtureDir,
    "departments",
    FALLBACK_DEPARTMENTS,
  );
  const academicYear =
    readFixture(fixtureDir, "academic-year") ?? FALLBACK_ACADEMIC_YEAR;

  const byCode = new Map(
    faculties.map((faculty) => [
      String(faculty.facultyCode ?? "").toUpperCase(),
      faculty,
    ]),
  );
  const capturedTemplates = new Map();
  for (const faculty of faculties) {
    const payload = readFixture(
      fixtureDir,
      `subject-load.${faculty.facultyCode}`,
    );
    if (payload) capturedTemplates.set(faculty.facultyCode, payload);
  }
  const capturedLoads = capturedLoadsByCode(fixtureDir);

  app.use((req, res, next) => {
    if (req.path === "/api/login/" || req.path === "/api/test") return next();
    if (req.get("authorization") !== `Bearer ${TOKEN}`) {
      return res.status(401).json({ error: "No access token provided." });
    }
    next();
  });

  app.get("/api/test", (_req, res) => res.json({ ok: true }));
  app.post("/api/login/", (_req, res) => res.json({ accessToken: TOKEN }));
  app.get("/api/user-account/", (_req, res) =>
    res.json({
      Code: "MOCK",
      Name: "Mock SIAS",
      Dept: 0,
      PeriodName: academicYear.periodName,
    }),
  );
  app.get("/api/faculties/", (_req, res) => res.json(faculties));
  app.get("/api/courses/", (_req, res) => res.json(programs ?? []));
  app.get("/api/sections/", (_req, res) => res.json(sections ?? []));
  app.get("/api/departments/", (_req, res) => res.json(departments ?? []));
  app.get("/api/academic-year", (_req, res) => res.json(academicYear));

  app.get(["/api/subject-load/", "/api/subject-load/raw"], (req, res) => {
    const code = String(req.query.instructor ?? "").trim().toUpperCase();
    if (!code) {
      return res.status(400).json({ error: "Instructor parameter is required." });
    }
    const faculty = byCode.get(code);
    if (!faculty) {
      return res
        .status(400)
        .json({ error: `Instructor code ${code} doesn't exist.` });
    }
    const payload =
      capturedTemplates.get(faculty.facultyCode) ?? syntheticLoad(faculty);
    if (req.path.endsWith("/raw")) return res.json(payload);
    const captured = capturedLoads.get(code);
    if (captured) return res.json(captured);
    return res.json(normalizeLoad(payload));
  });

  app.get("/api/student-curriculum/", (req, res) => {
    const student = String(req.query.student ?? "").trim();
    if (!student) {
      return res.status(400).json({ error: "Student parameter is required." });
    }
    const captured = readFixture(fixtureDir, "student-curriculum");
    return res.json(captured ?? syntheticStudentCurriculum(student));
  });

  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
  return app;
}

if (require.main === module) {
  const port = parsePort(process.argv.slice(2));
  createMockSiasApp().listen(port, "127.0.0.1", () => {
    process.stdout.write(`Mock SIAS listening on http://127.0.0.1:${port}\n`);
  });
}

module.exports = {
  createMockSiasApp,
  normalizeLoad,
  FALLBACK_FACULTIES,
  TOKEN,
};
