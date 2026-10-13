// Course/curriculum resolution for syllabus import.
//
// Detection precedence matters for correctness: text-derived course code beats
// instructor assignment beats "first course ever" — a wrong silent fallback
// would file the import under an unrelated course. Metadata is resolved from
// the latest records (settings -> curriculum -> last syllabus) rather than
// copied from the uploaded document, which is often outdated.
const { prisma } = require("../../../shared/lib/db");
const settingsService = require("../../settings");
const { ROLES } = require("../../../shared/constants/roles");
const { AppError } = require("../../../shared/utils/AppError");

/**
 * Resolve the authoritative course/curriculum metadata used to overwrite
 * metadata fields on import.
 *
 * Precedence (deliberate — DB records beat the uploaded document, which is
 * often outdated): academicYear settings > latest syllabus > current year;
 * semester settings > curriculum course > latest syllabus > "1st Semester";
 * instructors curriculum assignment > latest syllabus > the importing user.
 *
 * @returns {Promise<Object|null>} null when the course does not exist
 */
async function resolveLatestCourseMetadata({ courseId, curriculumId, user }) {
  if (!courseId) return null;

  const [course, curriculumCourse, settings, latestSyllabus] = await Promise.all([
    prisma.courses.findUnique({
      where: { id: courseId },
      include: { classes: true },
    }),
    curriculumId
      ? prisma.curriculumCourse.findUnique({
          where: { curriculumId_courseId: { curriculumId, courseId } },
          select: {
            semester: true,
            yearLevel: true,
            courseDescription: true,
            prerequisites: true,
            instructors: { select: { id: true, name: true, email: true, title: true } },
            curriculum: { select: { id: true, name: true, program: { select: { id: true, name: true } } } },
          },
        })
      : null,
    settingsService.getSettings(),
    prisma.syllabus.findFirst({
      where: {
        courseId,
        ...(curriculumId ? { curriculumId } : {}),
      },
      orderBy: { createdAt: "desc" },
      select: {
        academicYear: true,
        semester: true,
        yearLevel: true,
        contents: true,
        instructors: { select: { id: true, name: true, email: true, title: true } },
      },
    }),
  ]);

  if (!course) return null;

  const academicYear =
    settings?.academicYear ||
    latestSyllabus?.academicYear ||
    `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;

  const semester =
    settings?.semester ||
    curriculumCourse?.semester ||
    latestSyllabus?.semester ||
    "1st Semester";

  const yearLevel =
    Number(curriculumCourse?.yearLevel?.[0]) ||
    latestSyllabus?.yearLevel ||
    1;

  const instructors =
    curriculumCourse?.instructors?.length
      ? curriculumCourse.instructors
      : latestSyllabus?.instructors?.length
      ? latestSyllabus.instructors
      : user?.id
      ? [user]
      : [];

  return {
    course: {
      courseCode: course.courseCode,
      title: course.title,
      units: course.units ? `${course.units} units` : "",
      classes: course.classes || [],
    },
    curriculum: curriculumCourse
      ? {
          courseDescription: curriculumCourse.courseDescription,
          prerequisites: curriculumCourse.prerequisites,
          instructors,
          program: curriculumCourse.curriculum?.program,
        }
      : {
          courseDescription: "",
          prerequisites: "",
          instructors,
          program: null,
        },
    academicYear,
    semester,
    yearLevel,
    latestContents: latestSyllabus?.contents || null,
    latestSyllabus,
  };
}

// --- auto-detect course/curriculum from the extracted text when not provided ---
const COURSE_CODE_PATTERN = /\b([A-Z]{2,4})\s*(\d{3,4}[A-Z]?)\b/g;

// Institutional header stamps that pattern-match as course codes in the CSPC
// template (ISO 9001:2015 logo stamp, "SY 2025 - 2026" academic-year line) but
// are never the document's course.
const NON_COURSE_CODE_PREFIXES = new Set(["ISO", "SY", "AY"]);

const LABELED_COURSE_CODE_PATTERN =
  /(?:COURSE\s*CODE|COURSE\s*NO\.?|SUBJECT\s*CODE)\s*[:\-]\s*([A-Z]{2,4})\s*(\d{3,4}[A-Z]?)/g;

function codeCandidateForms(match) {
  const raw = `${match[1]} ${match[2]}`.replace(/\s+/g, " ").trim();
  const compact = `${match[1]}${match[2]}`.replace(/\s+/g, "");
  return [raw, compact];
}

function extractCourseCodeCandidates(extractedText) {
  const upperText = extractedText.toUpperCase();

  // Label-anchored first: a "COURSE CODE : X" line names the document's own
  // course regardless of where it lands in the extraction order. When present,
  // its candidates are the only ones tried — the unlabeled scan would pull
  // prerequisite codes and bind the wrong course.
  const labeled = [];
  for (const m of upperText.matchAll(LABELED_COURSE_CODE_PATTERN)) {
    labeled.push(...codeCandidateForms(m));
  }
  const uniqueLabeled = [...new Set(labeled)];
  if (uniqueLabeled.length > 0) return uniqueLabeled;

  // Fallback: first code-like occurrence that is not a header stamp. Later
  // codes come from prerequisite lines and would bind the wrong course.
  for (const m of upperText.matchAll(COURSE_CODE_PATTERN)) {
    if (NON_COURSE_CODE_PREFIXES.has(m[1])) continue;
    return [...new Set(codeCandidateForms(m))];
  }
  return [];
}

// Two-column layouts (CSPC template) share one physical line between the left
// VMGO column and the course-info block, so the label must be searched
// mid-line rather than anchored at line start.
const DEGREE_PROGRAM_LINE_PATTERN = /DEGREE\s*PROGRAM\s*[:\-]\s*(.+)$/i;

function extractDegreeProgram(extractedText) {
  for (const line of String(extractedText || "").split(/\r?\n/)) {
    const m = line.match(DEGREE_PROGRAM_LINE_PATTERN);
    if (m && m[1]) {
      return m[1].trim().replace(/[.\s]+$/, "").slice(0, 150);
    }
  }
  return "";
}

const PROGRAM_STOPWORDS = new Set(["OF", "IN", "THE", "AND", "A", "AN", "FOR"]);

// Score how well a DB program name matches the degree-program line extracted
// from the document (e.g. "Bachelor of Science in Information Technology" vs
// the stored "BSIT" or full name). 0 = no evidence, 1 = confident match.
function programMatchScore(programName, degreeText) {
  if (!programName || !degreeText) return 0;
  const pn = String(programName).toUpperCase();
  const dt = String(degreeText).toUpperCase();
  if (pn.includes(dt) || dt.includes(pn)) return 1;
  const tokens = pn.split(/[^A-Z0-9]+/).filter((t) => t && !PROGRAM_STOPWORDS.has(t));
  if (tokens.length === 0) return 0;
  let score = tokens.filter((t) => dt.includes(t)).length / tokens.length;
  const acronym = tokens.map((t) => t[0]).join("");
  if (acronym.length >= 2 && dt.includes(acronym)) score = 1;
  return score;
}

async function pickCurriculumForCourse(courseId, degreeProgram, user) {
  const placements = await prisma.curriculumCourse.findMany({
    where: { courseId, ...(user?.role === ROLES.INSTRUCTOR ? { instructors: { some: { id: user.id } } } : {}) },
    select: { curriculumId: true, curriculum: { select: { program: { select: { name: true } } } } },
  });
  if (placements.length === 0) return null;
  if (placements.length === 1) return placements[0].curriculumId;
  if (degreeProgram) {
    let bestId = null;
    let bestScore = 0;
    for (const p of placements) {
      const score = programMatchScore(p.curriculum?.program?.name, degreeProgram);
      if (score > bestScore) {
        bestScore = score;
        bestId = p.curriculumId;
      }
    }
    if (bestId) return bestId;
  }
  return placements.map((p) => p.curriculumId).sort()[0];
}

async function suggestCurriculumForProgram(degreeProgram) {
  if (!degreeProgram) return null;
  const curricula = await prisma.curriculum.findMany({
    select: { id: true, program: { select: { name: true } } },
  });
  let bestId = null;
  let bestScore = 0;
  for (const c of curricula) {
    const score = programMatchScore(c.program?.name, degreeProgram);
    if (score > bestScore) {
      bestScore = score;
      bestId = c.id;
    }
  }
  return bestId;
}

function extractCandidateCourseDetails(extractedText) {
  const codes = extractCourseCodeCandidates(extractedText);
  const candidateCode = codes[0] || "";

  let candidateTitle = "";
  const titleMatch = extractedText.match(/(?:course\s*title|descriptive\s*title|course\s*name)\s*[:-]?\s*([^\n\r]+)/i);
  if (titleMatch && titleMatch[1]) {
    candidateTitle = titleMatch[1].trim().replace(/^[:\-\s]+/, "").slice(0, 100);
  }

  let candidateUnits = 3;
  const unitsMatch = extractedText.match(/(?:credit\s*units?|units?|credits?)\s*[:-]?\s*(\d+)/i);
  if (unitsMatch && unitsMatch[1]) {
    candidateUnits = parseInt(unitsMatch[1], 10) || 3;
  }

  return {
    courseCode: candidateCode,
    title: candidateTitle,
    units: candidateUnits,
  };
}

/**
 * Resolve the import target from the document's own course code. Returns
 * courseNotFound when no DB course matches, so the user is prompted.
 */
async function detectCourseAndCurriculum({ extractedText, courseId, curriculumId, user }) {
  if (courseId && curriculumId) return { courseId, curriculumId, courseNotFound: false };

  let detectedCourseId = courseId;
  let detectedCurriculumId = curriculumId;
  const degreeProgram = extractDegreeProgram(extractedText);

  if (!detectedCourseId) {
    // Candidates are both spacing forms of the document's own course code.
    for (const c of extractCourseCodeCandidates(extractedText)) {
      try {
        const course = await prisma.courses.findFirst({
          where: { courseCode: { equals: c, mode: "insensitive" } },
          select: { id: true, courseCode: true },
        });
        if (course) {
          detectedCourseId = course.id;
          break;
        }
      } catch (_) {}
    }
  }

  // If no course exists in the database matching the syllabus document,
  // report it so the user can select an existing assigned course.
  if (!detectedCourseId) {
    const candidate = extractCandidateCourseDetails(extractedText);
    let suggestedCurriculumId = null;
    try {
      suggestedCurriculumId = await suggestCurriculumForProgram(degreeProgram);
    } catch (_) {}
    return {
      courseId: null,
      curriculumId: null,
      courseNotFound: true,
      suggestedCurriculumId,
      detectedCourse: { ...candidate, degreeProgram },
    };
  }

  if (detectedCourseId && !detectedCurriculumId) {
    try {
      detectedCurriculumId = await pickCurriculumForCourse(detectedCourseId, degreeProgram, user);
    } catch (_) {}
  }

  // If the course exists in the database but is not assigned to any curriculum yet,
  // we prompt the user to configure its placement so curriculumId is never null.
  if (detectedCourseId && !detectedCurriculumId) {
    if (user?.role === ROLES.INSTRUCTOR) {
      throw new AppError("You are not assigned to the course identified in this syllabus. Ask your Program Chair to update your teaching assignment before importing.", 403);
    }
    const existingCourse = await prisma.courses.findUnique({
      where: { id: detectedCourseId },
      select: { courseCode: true, title: true, units: true },
    });
    let suggestedCurriculumId = null;
    try {
      suggestedCurriculumId = await suggestCurriculumForProgram(degreeProgram);
    } catch (_) {}
    return {
      courseId: detectedCourseId,
      curriculumId: null,
      courseNotFound: true,
      suggestedCurriculumId,
      detectedCourse: {
        courseCode: existingCourse?.courseCode || "",
        title: existingCourse?.title || "",
        units: existingCourse?.units || 3,
        degreeProgram,
      },
    };
  }

  return {
    courseId: detectedCourseId,
    curriculumId: detectedCurriculumId,
    courseNotFound: false,
  };
}

module.exports = {
  resolveLatestCourseMetadata,
  detectCourseAndCurriculum,
};
