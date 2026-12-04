"use strict";

// Course matching and catalog planning for the sync.

const {
  normalizeCode,
  isLegacySubjectLoad,
  readLegacySubjectLoad,
  text,
} = require("../normalize");

function normalizeTitle(value) {
  const raw = text(value);
  return raw ? raw.toLowerCase().replace(/\s+/g, " ").trim() : "";
}

// Match by explicit SIAS alias, then code, then code + title.
// Ambiguous candidates are reported, never guessed.
function matchCourse({ code, title, id }, courses) {
  // An explicit course id comes from an elective mapping: the chair already
  // chose the course, so never re-guess by code.
  if (id) {
    const exact = courses.find((course) => course.id === id);
    if (exact) return { course: exact, matchedBy: "electiveMapping" };
  }

  const key = normalizeCode(code);
  if (!key) return { reason: "invalid", candidates: [] };

  const alias = courses.filter((course) => normalizeCode(course.siasCourseCode) === key);
  if (alias.length === 1) return { course: alias[0], matchedBy: "siasCourseCode" };
  if (alias.length > 1) {
    return { reason: "ambiguous", candidates: alias.map((course) => course.id) };
  }

  const direct = courses.filter((course) => normalizeCode(course.courseCode) === key);
  if (direct.length === 1) return { course: direct[0], matchedBy: "courseCode" };
  if (direct.length > 1) {
    const titleKey = normalizeTitle(title);
    const titled = titleKey
      ? direct.filter((course) => normalizeTitle(course.title) === titleKey)
      : [];
    if (titled.length === 1) return { course: titled[0], matchedBy: "courseCode+title" };
    return { reason: "ambiguous", candidates: direct.map((course) => course.id) };
  }

  return { reason: "not_found", candidates: [] };
}

function toNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

// The normalized load is the catalog for this run. Dedupe by code and
// keep the largest unit value. Legacy captures are accepted too.
function buildSubjectCatalog(input) {
  const rows = input.flatMap((item) =>
    isLegacySubjectLoad(item) ? readLegacySubjectLoad(item) : [item],
  );
  const byCode = new Map();
  for (const row of rows) {
    const code = text(row?.subject ?? row?.subjectCode);
    if (!code) continue;
    const key = normalizeCode(code);
    if (!key) continue;
    const title = text(row?.subjectTitle ?? row?.subjectName);
    const units = toNumber(row?.units ?? row?.subjectUnits);
    const current = byCode.get(key) ?? { code, title: title ?? null, units: null };
    if (units != null) {
      current.units = current.units == null ? units : Math.max(current.units, units);
    }
    if (!current.title && title) current.title = title;
    byCode.set(key, current);
  }
  return [...byCode.values()];
}

// Decide which courses to create, update, or leave alone.
// Write title and units only.
function planCourses({ catalog, courses, overwriteManualCourses = false, syncedAt = new Date() }) {
  const coursesToCreate = [];
  const updatesById = new Map();
  const ambiguousCourses = [];
  let coursesSkippedManual = 0;
  const coursesSkippedManualList = [];
  let coursesUnchanged = 0;

  for (const subject of catalog) {
    const match = matchCourse(subject, courses);
    if (match.reason === "ambiguous") {
      ambiguousCourses.push({
        code: subject.code,
        title: subject.title ?? null,
        candidates: match.candidates,
      });
      continue;
    }
    if (match.reason === "not_found" || match.reason === "invalid") {
      if (match.reason === "invalid") continue;
      coursesToCreate.push({
        courseCode: subject.code,
        title: subject.title || subject.code,
        units: subject.units ?? 0,
        siasCourseCode: subject.code,
        manualOverride: false,
        siasSyncedAt: syncedAt,
      });
      continue;
    }

    const course = match.course;
    const title = subject.title || course.title;
    const units = subject.units ?? course.units;
    const changed =
      normalizeTitle(course.title) !== normalizeTitle(title) ||
      Number(course.units) !== Number(units);

    if (course.manualOverride && !overwriteManualCourses) {
      coursesSkippedManual += 1;
      coursesSkippedManualList.push({
        id: course.id,
        courseCode: course.courseCode,
        title: course.title,
      });
      continue;
    }
    // A forced overwrite adopts the remote values and resumes SIAS
    // management, even when title and units happen to be identical.
    if ((course.manualOverride && overwriteManualCourses) || changed) {
      updatesById.set(course.id, {
        id: course.id,
        title,
        units: Number(units),
        manualOverride: false,
        siasSyncedAt: syncedAt,
      });
    } else {
      coursesUnchanged += 1;
    }
  }

  return {
    coursesToCreate,
    courseUpdates: [...updatesById.values()],
    ambiguousCourses,
    coursesSkippedManual,
    coursesSkippedManualList,
    coursesUnchanged,
  };
}

module.exports = {
  matchCourse,
  toNumber,
  buildSubjectCatalog,
  planCourses,
};
