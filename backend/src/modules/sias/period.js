"use strict";

const PERIOD_PATTERN = /^(\d{2})-([0-9S])$/i;
const SEMESTER_BY_CODE = {
  1: "1st Semester",
  2: "2nd Semester",
  3: "Summer",
  S: "Summer",
};

/** Parse "25-1" into period, academic year, and semester. */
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

module.exports = { parsePeriod };
