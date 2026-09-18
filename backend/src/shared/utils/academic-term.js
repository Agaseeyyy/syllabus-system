// Academic term ordering inside one academic year. Curriculum placements store a
// semester only; the academic year always comes from system settings.
const SEMESTER_ORDER = ["1st Semester", "2nd Semester", "Summer"];

// Legacy rows store the short forms "1st" and "2nd".
function normalizeSemester(value) {
  if (value === "1st") return SEMESTER_ORDER[0];
  if (value === "2nd") return SEMESTER_ORDER[1];
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Compares a curriculum placement's semester with the active semester.
 *
 * @param {unknown} placementSemester Semester stored on the placement row.
 * @param {unknown} activeSemester Semester from system settings.
 * @returns {"open" | "upcoming" | "closed" | "unknown"} "unknown" when either
 *   side cannot be classified, so callers never block on a term they cannot read.
 */
function getPlacementTermStatus(placementSemester, activeSemester) {
  const placementIndex = SEMESTER_ORDER.indexOf(normalizeSemester(placementSemester));
  const activeIndex = SEMESTER_ORDER.indexOf(normalizeSemester(activeSemester));

  if (placementIndex === -1 || activeIndex === -1) return "unknown";
  if (placementIndex === activeIndex) return "open";
  return placementIndex > activeIndex ? "upcoming" : "closed";
}

/**
 * Builds the reason a placement may not start a syllabus yet, or has finished.
 *
 * @param {unknown} placementSemester Semester stored on the placement row.
 * @param {unknown} activeSemester Semester from system settings.
 * @returns {string | null} null when the placement is open or cannot be classified.
 */
function getPlacementTermBlockMessage(placementSemester, activeSemester) {
  const status = getPlacementTermStatus(placementSemester, activeSemester);
  if (status !== "upcoming" && status !== "closed") return null;

  const placement = normalizeSemester(placementSemester);
  const active = normalizeSemester(activeSemester);

  return status === "upcoming"
    ? `Syllabus creation opens in ${placement}. The active term is ${active}.`
    : `${placement} has ended. The active term is ${active}.`;
}

module.exports = {
  SEMESTER_ORDER,
  normalizeSemester,
  getPlacementTermStatus,
  getPlacementTermBlockMessage,
};
