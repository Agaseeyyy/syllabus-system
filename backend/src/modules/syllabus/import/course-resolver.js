// Course/curriculum resolution for syllabus import.
//
// Detection precedence matters for correctness: text-derived course code beats
// instructor assignment beats "first course ever" — a wrong silent fallback
// would file the import under an unrelated course. Metadata is resolved from
// the latest records (settings -> curriculum -> last syllabus) rather than
// copied from the uploaded document, which is often outdated.
const { prisma } = require("../../../shared/lib/db");
const settingsService = require("../../settings/settings.service");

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
    settingsService.get(),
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

function extractCourseCodeCandidates(extractedText) {
  const candidates = [];
  const upperText = extractedText.toUpperCase();
  let m;
  const pattern = new RegExp(COURSE_CODE_PATTERN.source, "g");
  while ((m = pattern.exec(upperText)) !== null) {
    const raw = `${m[1]} ${m[2]}`.replace(/\s+/g, " ").trim();
    const compact = `${m[1]}${m[2]}`.replace(/\s+/g, "");
    candidates.push(raw, compact);
    if (candidates.length > 10) break;
  }
  return [...new Set(candidates)];
}

/**
 * Auto-detect the target course/curriculum for an import when the client did
 * not provide both. Course-code candidates are matched case-insensitively in
 * both "IT 3111" and "IT3111" forms before falling back to the user's first
 * instructor assignment, then to the first course in the DB.
 *
 * @returns {Promise<{courseId: string|null, curriculumId: string|null}>}
 */
function extractCandidateCourseDetails(extractedText) {
  const codes = extractCourseCodeCandidates(extractedText);
  const candidateCode = codes[0] || "";

  let candidateTitle = "";
  const titleMatch = extractedText.match(/(?:course\s*title|descriptive\s*title|course\s*name)\s*[:\-]?\s*([^\n\r]+)/i);
  if (titleMatch && titleMatch[1]) {
    candidateTitle = titleMatch[1].trim().replace(/^[:\-\s]+/, "").slice(0, 100);
  }

  let candidateUnits = 3;
  const unitsMatch = extractedText.match(/(?:credit\s*units?|units?|credits?)\s*[:\-]?\s*(\d+)/i);
  if (unitsMatch && unitsMatch[1]) {
    candidateUnits = parseInt(unitsMatch[1], 10) || 3;
  }

  return {
    courseCode: candidateCode,
    title: candidateTitle,
    units: candidateUnits,
  };
}

async function detectCourseAndCurriculum({ extractedText, courseId, curriculumId, user }) {
  if (courseId && curriculumId) return { courseId, curriculumId, courseNotFound: false };

  let detectedCourseId = courseId;
  let detectedCurriculumId = curriculumId;

  if (!detectedCourseId) {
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
        const alt = c.includes(" ") ? c.replace(/\s/g, "") : c.replace(/([A-Z]+)(\d)/, "$1 $2");
        if (alt !== c) {
          const altCourse = await prisma.courses.findFirst({
            where: { courseCode: { equals: alt, mode: "insensitive" } },
            select: { id: true, courseCode: true },
          });
          if (altCourse) {
            detectedCourseId = altCourse.id;
            break;
          }
        }
      } catch (_) {}
    }
  }

  // If no course exists in the database matching the syllabus document,
  // report it so the user can be prompted to create/assign the course.
  if (!detectedCourseId) {
    const candidate = extractCandidateCourseDetails(extractedText);
    return {
      courseId: null,
      curriculumId: null,
      courseNotFound: true,
      detectedCourse: candidate,
    };
  }

  if (detectedCourseId && !detectedCurriculumId) {
    try {
      const cc = await prisma.curriculumCourse.findFirst({
        where: { courseId: detectedCourseId },
        select: { curriculumId: true },
        orderBy: { curriculumId: "asc" },
      });
      if (cc) {
        detectedCurriculumId = cc.curriculumId;
      }
    } catch (_) {}
  }

  // If the course exists in the database but is not assigned to any curriculum yet,
  // we prompt the user to configure its placement so curriculumId is never null.
  if (detectedCourseId && !detectedCurriculumId) {
    const existingCourse = await prisma.courses.findUnique({
      where: { id: detectedCourseId },
      select: { courseCode: true, title: true, units: true },
    });
    return {
      courseId: detectedCourseId,
      curriculumId: null,
      courseNotFound: true,
      detectedCourse: {
        courseCode: existingCourse?.courseCode || "",
        title: existingCourse?.title || "",
        units: existingCourse?.units || 3,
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
