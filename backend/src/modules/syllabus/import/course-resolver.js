// Course/program resolution for syllabus import.
//
// Detection precedence matters for correctness: text-derived course code beats
// instructor assignment beats "first course ever" — a wrong silent fallback
// would file the import under an unrelated course. Metadata is resolved from
// the latest records (settings -> program plan -> last syllabus) rather than
// copied from the uploaded document, which is often outdated.
const { prisma } = require("../../../shared/lib/db");
const settingsService = require("../../settings");
const { ROLES } = require("../../../shared/constants/roles");
const { AppError } = require("../../../shared/utils/AppError");

/**
 * Resolve the authoritative course/program metadata used to overwrite
 * metadata fields on import.
 *
 * Precedence (deliberate — DB records beat the uploaded document, which is
 * often outdated): academicYear settings > latest syllabus > current year;
 * semester settings > program course > latest syllabus > "1st Semester";
 * instructors program-plan assignment > latest syllabus > the importing user.
 *
 * @returns {Promise<Object|null>} null when the course does not exist
 */
async function resolveLatestCourseMetadata({ courseId, programId, user }) {
  if (!courseId) return null;

  const [course, programCourse, settings, latestSyllabus] = await Promise.all([
    prisma.courses.findUnique({
      where: { id: courseId },
      include: { classes: true },
    }),
    programId
      ? prisma.programCourse.findUnique({
          where: { programId_courseId: { programId, courseId } },
          select: {
            semester: true,
            yearLevel: true,
            courseDescription: true,
            prerequisites: true,
            instructors: {
              select: {
                id: true,
                name: true,
                email: true,
                title: true,
                credentials: true,
              },
            },
            program: { select: { id: true, name: true } },
          },
        })
      : null,
    settingsService.getSettings(),
    prisma.syllabus.findFirst({
      where: {
        courseId,
        ...(programId ? { programId } : {}),
      },
      orderBy: { createdAt: "desc" },
      select: {
        academicYear: true,
        semester: true,
        yearLevel: true,
        contents: true,
        instructors: {
          select: {
            id: true,
            name: true,
            email: true,
            title: true,
            credentials: true,
          },
        },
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
    programCourse?.semester ||
    latestSyllabus?.semester ||
    "1st Semester";

  const yearLevel =
    Number(programCourse?.yearLevel?.[0]) ||
    latestSyllabus?.yearLevel ||
    1;

  const instructors =
    programCourse?.instructors?.length
      ? programCourse.instructors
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
    programCourse: programCourse
      ? {
          courseDescription: programCourse.courseDescription,
          prerequisites: programCourse.prerequisites,
          instructors,
          program: programCourse.program,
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

// --- auto-detect course/program from the extracted text when not provided ---
const COURSE_CODE_PATTERN = /\b([A-Z]{2,4})\s*(\d{3,4}[A-Z]?)\b/g;

// Institutional header stamps that pattern-match as course codes in the CSPC
// template (ISO 9001:2015 logo stamp, "SY 2025 - 2026" academic-year line) but
// are never the document's course.
const NON_COURSE_CODE_PREFIXES = new Set(["ISO", "SY", "AY"]);

const LABELED_COURSE_CODE_PATTERN =
  /(?:COURSE\s*CODE|COURSE\s*NO\.?|SUBJECT\s*CODE)\s*[-:]\s*([A-Z]{2,4})\s*(\d{3,4}[A-Z]?)/g;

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
const DEGREE_PROGRAM_LINE_PATTERN = /DEGREE\s*PROGRAM\s*[-:]\s*(.+)$/i;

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

async function pickProgramForCourse(courseId, degreeProgram, user) {
  const placements = await prisma.programCourse.findMany({
    where: { courseId, ...(user?.role === ROLES.INSTRUCTOR ? { instructors: { some: { id: user.id } } } : {}) },
    select: { programId: true, program: { select: { name: true } } },
  });
  if (placements.length === 0) return null;
  if (placements.length === 1) return placements[0].programId;
  if (degreeProgram) {
    let bestId = null;
    let bestScore = 0;
    for (const p of placements) {
      const score = programMatchScore(p.program?.name, degreeProgram);
      if (score > bestScore) {
        bestScore = score;
        bestId = p.programId;
      }
    }
    if (bestId) return bestId;
  }
  return placements.map((p) => p.programId).sort()[0];
}

async function suggestProgramForDegree(degreeProgram) {
  if (!degreeProgram) return null;
  const programs = await prisma.program.findMany({
    select: { id: true, name: true },
  });
  let bestId = null;
  let bestScore = 0;
  for (const program of programs) {
    const score = programMatchScore(program.name, degreeProgram);
    if (score > bestScore) {
      bestScore = score;
      bestId = program.id;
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

// Course-code comparison for the early import decision: case-insensitive and
// spacing-insensitive, so "ITEC 321", "itec321" and " ITEC  321 " are the
// same code. Comparison only; the stored/displayed code is never rewritten.
function normalizeCourseCode(code) {
  return String(code || "").toUpperCase().replace(/\s+/g, "");
}

function courseCodesMatch(firstCode, secondCode) {
  const first = normalizeCourseCode(firstCode);
  const second = normalizeCourseCode(secondCode);
  return Boolean(first && second && first === second);
}

// The document's own course identity, read from the extracted text alone.
// Exported so the import service can run the course decision even when the
// caller supplied explicit course/program ids (detectCourseAndProgram still
// short-circuits in that case, unchanged).
function extractDocumentCourseIdentity(extractedText) {
  return {
    ...extractCandidateCourseDetails(extractedText),
    degreeProgram: extractDegreeProgram(extractedText),
  };
}

// Only an explicit opt-in counts: the second-pass form field arrives as the
// string "true" through multipart, JSON callers may send a real boolean.
function parseCourseOverrideFlag(value) {
  return value === true || value === "true" || value === "1";
}

/**
 * Pure early-decision gate for syllabus import, evaluated after extraction/
 * detection and assignment validation and before any AI mapping.
 *
 * `allowCourseOverride` skips the decision only when a concrete course and
 * program target already resolved; without one there is nothing safe to
 * continue with, so the decision still fires. Course existence, program
 * existence, and instructor assignment are validated by the caller and are
 * never bypassed here.
 */
function evaluateImportCourseDecision({
  documentCourseCode,
  selectedCourseCode = null,
  hasSelectedCourse = false,
  resolvedCourseId = null,
  resolvedProgramId = null,
  courseNotFound = false,
  allowCourseOverride = false,
} = {}) {
  const proceed = {
    requiresCourseDecision: false,
    decision: null,
    courseCodeMissing: false,
    courseNotFound: false,
    courseMismatch: false,
  };
  const decide = (decision) => ({
    requiresCourseDecision: true,
    decision,
    courseCodeMissing: decision === "missing_code",
    courseNotFound: decision === "not_found",
    courseMismatch: decision === "mismatch",
  });

  if (allowCourseOverride && resolvedCourseId && resolvedProgramId) return proceed;

  if (!normalizeCourseCode(documentCourseCode)) return decide("missing_code");

  if (hasSelectedCourse) {
    if (!courseCodesMatch(documentCourseCode, selectedCourseCode)) {
      return decide("mismatch");
    }
    // The document matches the selected course, but without a program
    // placement there is still no complete target to file the import under.
    if (!resolvedProgramId) return decide("not_found");
    return proceed;
  }

  if (courseNotFound || !resolvedCourseId || !resolvedProgramId) {
    return decide("not_found");
  }
  return proceed;
}

/**
 * Resolve the import target from the document's own course code. Returns
 * courseNotFound when no DB course matches, so the user is prompted.
 */
async function detectCourseAndProgram({ extractedText, courseId, programId, user }) {
  if (courseId && programId) return { courseId, programId, courseNotFound: false };

  let detectedCourseId = courseId;
  let detectedProgramId = programId;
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
    let suggestedProgramId = null;
    try {
      suggestedProgramId = await suggestProgramForDegree(degreeProgram);
    } catch (_) {}
    return {
      courseId: null,
      programId: null,
      courseNotFound: true,
      suggestedProgramId,
      detectedCourse: { ...candidate, degreeProgram },
    };
  }

  if (detectedCourseId && !detectedProgramId) {
    try {
      detectedProgramId = await pickProgramForCourse(detectedCourseId, degreeProgram, user);
    } catch (_) {}
  }

  // If the course exists in the database but is not placed in any program yet,
  // we prompt the user to configure its placement so programId is never null.
  if (detectedCourseId && !detectedProgramId) {
    if (user?.role === ROLES.INSTRUCTOR) {
      throw new AppError("You are not assigned to the course identified in this syllabus. Ask your Program Chair to update your teaching assignment before importing.", 403);
    }
    const existingCourse = await prisma.courses.findUnique({
      where: { id: detectedCourseId },
      select: { courseCode: true, title: true, units: true },
    });
    let suggestedProgramId = null;
    try {
      suggestedProgramId = await suggestProgramForDegree(degreeProgram);
    } catch (_) {}
    return {
      courseId: detectedCourseId,
      programId: null,
      courseNotFound: true,
      suggestedProgramId,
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
    programId: detectedProgramId,
    courseNotFound: false,
  };
}

module.exports = {
  resolveLatestCourseMetadata,
  detectCourseAndProgram,
  normalizeCourseCode,
  courseCodesMatch,
  extractDocumentCourseIdentity,
  parseCourseOverrideFlag,
  evaluateImportCourseDecision,
};
