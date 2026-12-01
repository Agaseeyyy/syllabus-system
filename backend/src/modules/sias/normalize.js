"use strict";

// SIAS speaks period codes ("25-1"), faculty codes ("AZZLER"), and subject
// codes that may or may not match this app's course codes. Everything that
// touches those strings lives here so the sync service only sees a stable
// shape.

const PERIOD_PATTERN = /^(\d{2})-([0-9S])$/i;
const SEMESTER_BY_CODE = {
  1: "1st Semester",
  2: "2nd Semester",
  3: "Summer",
  S: "Summer",
};

function text(value) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed || null;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (value && typeof value === "object") {
    return text(
      value.code ??
        value.courseCode ??
        value.subjectCode ??
        value.name ??
        value.title ??
        value.label,
    );
  }
  return null;
}

function normalizeCode(value) {
  const raw = text(value);
  return raw ? raw.toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
}

function normalizeName(value) {
  const raw = text(value);
  return raw
    ? raw
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";
}

/**
 * Order-insensitive name key for matching app users to the SIAS faculty list.
 *
 * SIAS returns "Paguio, Noel V." while the app stores "Noel Paguio". Sort the
 * tokens and drop middle initials and suffixes so both forms meet. Keep
 * multi-letter middle names: "Maria Cruz Santos" must not match "Maria Santos".
 */
const NAME_SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv"]);

function nameKey(value) {
  return normalizeName(value)
    .split(" ")
    .filter((token) => token.length > 1 && !NAME_SUFFIXES.has(token))
    .sort()
    .join(" ");
}

/**
 * Loose first+last key for Google accounts, which often omit the middle name
 * or middle initial that SIAS stores. Handles both "First Middle Last" and
 * the SIAS "Last, First Middle" form. Only use this after nameKey misses.
 */
function firstLastKey(value) {
  const raw = text(value);
  if (!raw) return "";

  if (raw.includes(",")) {
    const [lastPart, firstPart] = raw.split(",", 2);
    const lastTokens = normalizeName(lastPart)
      .split(" ")
      .filter((token) => token && !NAME_SUFFIXES.has(token));
    const firstTokens = normalizeName(firstPart)
      .split(" ")
      .filter((token) => token && !NAME_SUFFIXES.has(token));
    const first = firstTokens[0];
    const last = lastTokens[lastTokens.length - 1];
    return first && last ? `${first} ${last}` : "";
  }

  const tokens = normalizeName(raw)
    .split(" ")
    .filter((token) => token && !NAME_SUFFIXES.has(token));
  if (tokens.length < 2) return "";
  return `${tokens[0]} ${tokens[tokens.length - 1]}`;
}

/**
 * Parse a SIAS period into the app's academic year and semester.
 *
 * @param {string} period "25-1", "25-2", "25-3"
 * @returns {{ periodCode: string, academicYear: string, semester: string } | null}
 */
function parsePeriod(period) {
  const match = PERIOD_PATTERN.exec(String(period ?? "").trim());
  if (!match) return null;
  const semesterCode = match[2].toUpperCase();
  const semester = SEMESTER_BY_CODE[semesterCode];
  if (!semester) return null;
  const startYear = 2000 + Number(match[1]);
  return {
    periodCode: `${match[1]}-${semesterCode}`,
    academicYear: `${startYear}-${startYear + 1}`,
    semester,
  };
}

/**
 * Turn a response body into the row array it carries. Accepts an array, a
 * named array under a wrapper key, or an object map keyed by code.
 */
function unwrapRows(payload, keys = ["data", "rows", "items", "results"]) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];

  for (const key of keys) {
    if (Array.isArray(payload[key])) return payload[key];
    if (payload[key] && typeof payload[key] === "object") {
      const nested = unwrapRows(payload[key], keys);
      if (nested.length > 0) return nested;
    }
  }

  const entries = Object.entries(payload).filter(
    ([, value]) => value && typeof value === "object" && !Array.isArray(value),
  );
  if (entries.length > 0 && entries.length === Object.keys(payload).length) {
    return entries.map(([key, value]) => ({ code: key, ...value }));
  }
  return [];
}

function firstObject(payload) {
  const rows = unwrapRows(payload);
  return rows.length > 0 && rows[0] && typeof rows[0] === "object"
    ? Object.keys(rows[0])
    : [];
}

function readFacultyRow(row) {
  if (!row || typeof row !== "object") return null;
  const code = text(
    row.code ??
      row.instructorCode ??
      row.facultyCode ??
      row.username ??
      row.employeeId ??
      row.id,
  );
  if (!code) return null;
  return {
    code,
    normalizedCode: normalizeCode(code),
    name: text(
      row.name ??
        row.fullName ??
        row.full_name ??
        row.facultyName ??
        row.instructorName,
    ),
    email: text(row.email ?? row.emailAddress ?? row.email_address),
    departmentCode: text(row.departmentCode ?? row.Dept ?? row.department),
    departmentName: text(row.departmentName),
  };
}

function parseSection(section) {
  const raw = text(section);
  if (!raw) return {};
  // "BSIT 3B" -> program BSIT, year 3. Keep the raw section for display.
  const match = /^([A-Za-z]+)\s*[- ]?\s*(\d)/.exec(raw);
  if (!match) return {};
  const yearLevel = Number(match[2]);
  return {
    programCode: match[1].toUpperCase(),
    yearLevel: Number.isInteger(yearLevel) && yearLevel > 0 ? yearLevel : null,
  };
}

/**
 * The SIAS web UI and the REST /subject-load/raw endpoint share one shape:
 * a positional row list plus id dictionaries. The UI uses it because the
 * normalized REST endpoint can be empty for an account whose department is not
 * set. Expand it into the same object rows readSubjectLoadRow understands.
 */
function isLegacySubjectLoad(payload) {
  return Boolean(
    payload &&
      typeof payload === "object" &&
      !Array.isArray(payload) &&
      Array.isArray(payload.list) &&
      payload.sectionDict &&
      typeof payload.sectionDict === "object" &&
      payload.subjectDict &&
      typeof payload.subjectDict === "object" &&
      payload.instDict &&
      typeof payload.instDict === "object",
  );
}

function scaledNumber(value, divisor) {
  const raw = text(value);
  if (!raw) return null;
  const number = Number(raw);
  return Number.isFinite(number) ? number / divisor : null;
}

function readLegacySubjectLoad(payload) {
  if (!isLegacySubjectLoad(payload)) return [];
  const rows = [];
  for (const raw of payload.list) {
    if (!Array.isArray(raw) || raw.length <= 19) continue;
    const instructorId = text(raw[19]);
    // Rows without a class or instructor are unassigned placeholders, not
    // assignments. They must not look like a partial parse.
    if (!instructorId || instructorId === "0") continue;

    const instructor = payload.instDict[instructorId] ?? null;
    const subjectId = text(raw[2]);
    const subject = subjectId ? payload.subjectDict[subjectId] ?? null : null;
    const sectionId = text(raw[1]);
    const section = sectionId ? payload.sectionDict[sectionId] ?? null : null;

    // Keep a row even when the ids do not resolve. readSubjectLoadRow returns
    // null for it, which raises the unrecognized-row count and blocks --apply
    // unless the omission is deliberate.
    rows.push({
      instructor: text(instructor?.Code),
      instructorName: text(instructor?.Name),
      subject: text(subject?.Code),
      subjectTitle: text(subject?.Name),
      section: section ?? null,
      class: text(raw[0]),
      schedule: text(raw[11]),
      room: text(raw[13]),
      units: scaledNumber(raw[4], 100),
      size: scaledNumber(raw[18], 1),
      component: text(raw[12]),
    });
  }
  return rows;
}

/**
 * The same payload's subject dictionary is the department's course catalog.
 * Return only subjects that appear in the load, deduplicated by code. Lab
 * component rows can carry fewer units than the lecture, so the largest value
 * is the course unit.
 */
function readLegacySubjects(payload) {
  if (!isLegacySubjectLoad(payload)) return [];
  const subjects = new Map();
  for (const raw of payload.list) {
    if (!Array.isArray(raw) || raw.length <= 19) continue;
    const subjectId = text(raw[2]);
    const subject = subjectId ? payload.subjectDict[subjectId] : null;
    const code = text(subject?.Code);
    if (!code) continue;
    const units = scaledNumber(raw[4], 100);
    const current = subjects.get(code) ?? {
      code,
      title: text(subject?.Name),
      units: null,
    };
    if (units != null) {
      const rounded = Math.round(units);
      current.units =
        current.units == null ? rounded : Math.max(current.units, rounded);
    }
    subjects.set(code, current);
  }
  return [...subjects.values()];
}

function readSubjectLoadRow(row) {
  if (!row || typeof row !== "object") return null;

  const instructorCode = text(
    row.instructor ??
      row.instructorCode ??
      row.faculty ??
      row.facultyCode ??
      row.username ??
      row.employeeId,
  );
  const instructorName = text(
    row.instructorName ??
      row.instructor_name ??
      row.facultyName ??
      row.faculty_name ??
      (row.instructor && typeof row.instructor === "object"
        ? row.instructor.name ?? row.instructor.fullName
        : null),
  );
  // `subject` is the class subject. `course` in SIAS is the program
  // (BSIT/BSCS/...), not another spelling of the subject.
  const subject = row.subject ?? row.subjectCode ?? row.courseCode;
  const subjectCode = text(subject);
  const section = text(
    row.section ?? row.sectionName ?? row.classSection ?? row.sectionCode,
  );
  const classCode = text(
    row.class ?? row.classCode ?? row.classId ?? row.classID,
  );
  const fromSection = parseSection(section);
  const explicitYear = Number(row.year ?? row.yearLevel ?? row.level);
  const yearLevel =
    Number.isInteger(explicitYear) && explicitYear > 0
      ? explicitYear
      : fromSection.yearLevel ?? null;
  const programCode =
    text(row.program ?? row.programCode)?.toUpperCase() ??
    fromSection.programCode ??
    text(row.course)?.toUpperCase() ??
    null;

  if (!subjectCode || (!instructorCode && !instructorName)) return null;

  return {
    instructorCode,
    instructorName,
    normalizedInstructorCode: normalizeCode(instructorCode),
    subjectCode,
    normalizedSubjectCode: normalizeCode(subjectCode),
    subjectTitle: text(
      (subject && typeof subject === "object" ? subject.title : null) ??
        row.subjectTitle ??
        row.descriptiveTitle,
    ),
    section,
    classCode,
    sectionKey: normalizeCode(classCode || section) || "default",
    programCode: programCode ? programCode.toUpperCase() : null,
    yearLevel,
    schedule:
      row.schedule ??
      row.schedules ??
      row.time ??
      row.classSchedule ??
      null,
    raw: row,
  };
}

function asNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** Normalize one /subject-load/ row and stamp the queried instructor. */
function readNormalizedRow(row, { instructorCode, instructorName }) {
  if (!row || typeof row !== "object") return null;
  const subject = text(row.subjectCode ?? row.subject ?? row.courseCode);
  if (!subject) return null;
  const schedules = Array.isArray(row.classSchedules) ? row.classSchedules : [];
  const readable = schedules
    .map((entry) => {
      const time = [entry?.start, entry?.end].filter(Boolean).join("-");
      return [entry?.day, time].filter(Boolean).join(" ");
    })
    .filter(Boolean)
    .join("; ");
  return {
    subject,
    subjectTitle: text(row.subjectName ?? row.subjectTitle ?? row.descriptiveTitle),
    section: text(row.sectionCode ?? row.section ?? row.sectionName),
    classCode: text(row.classCode ?? row.class ?? row.classId),
    // Use subject units, never load units. A 5.0 load can still be 3.0 units.
    units: asNumber(row.subjectUnits ?? row.units),
    schedule: readable || row.schedule || null,
    room:
      text(row.room) ||
      schedules.map((entry) => text(entry?.room)).filter(Boolean).join(", ") ||
      null,
    component:
      text(row.component) ||
      [...new Set(schedules.map((entry) => text(entry?.type)).filter(Boolean))].join(", ") ||
      null,
    classSchedules: schedules,
    lectureHours: asNumber(row.lectureHours),
    laboratoryHours: asNumber(row.laboratoryHours),
    lectureUnits: asNumber(row.lectureUnits),
    laboratoryUnits: asNumber(row.laboratoryUnits),
    loadUnits: asNumber(row.loadUnits),
    classDuration: row.classDuration ?? null,
    classSize: asNumber(row.classSize),
    instructorCode,
    instructorName,
  };
}

/** Idempotent key for a term row. */
function assignmentKey({ courseId, instructorId, term, sectionKey }) {
  return [
    courseId,
    instructorId,
    term.academicYear,
    term.semester,
    sectionKey || "default",
  ].join("|");
}

module.exports = {
  parsePeriod,
  unwrapRows,
  firstObject,
  readFacultyRow,
  isLegacySubjectLoad,
  readLegacySubjectLoad,
  readLegacySubjects,
  readSubjectLoadRow,
  readNormalizedRow,
  parseSection,
  normalizeCode,
  normalizeName,
  nameKey,
  firstLastKey,
  text,
  assignmentKey,
};
