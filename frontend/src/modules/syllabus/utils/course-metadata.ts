import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";

export const COURSE_METADATA_FIELDS = new Set([
  "course_title",
  "courseTitle",
  "title",
  "course_code",
  "courseCode",
  "code",
  "course_description",
  "courseDescription",
  "description",
  "units",
  "semester",
  "academic_year",
  "academicYear",
  "year_level",
  "yearLevel",
  "program_name",
  "programName",
]);

function normalizedMetaKey(name: string) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/[\s_-]/g, "");
}

export function inferCourseMetadataByVariableName(
  name: string,
  meta: {
    course?: {
      courseCode?: string;
      title?: string;
      units?: number;
      courseDescription?: string | null;
    };
    programs?: { name: string }[];
    academicYear?: string;
    semester?: string;
    yearLevel?: number;
  },
): string | undefined {
  if (!meta.course) return undefined;
  const key = normalizedMetaKey(name);
  const { course, academicYear, semester } = meta;

  const titleMatch =
    key === "title" ||
    key === "coursename" ||
    key === "coursetitle" ||
    key === "nameofcourse" ||
    key === "subject" ||
    key === "subjecttitle" ||
    key === "coursesubject" ||
    (key.includes("course") && key.includes("title"));
  if (titleMatch) return course.title ?? "";

  const codeMatch =
    key === "coursecode" ||
    key === "code" ||
    key === "subjectcode" ||
    key === "catalognumber" ||
    key === "coursesnumber" ||
    (key.includes("course") && key.includes("code"));
  if (codeMatch) return course.courseCode ?? "";

  const unitsMatch =
    key === "units" ||
    key === "lecunits" ||
    key === "creditunits" ||
    key === "numberofunits" ||
    key === "courseunits" ||
    key.endsWith("units") ||
    (key.includes("credit") && key.includes("unit"));
  if (unitsMatch)
    return course.units === undefined || course.units === null
      ? ""
      : String(course.units);

  const descMatch =
    key === "description" ||
    key === "coursedescription" ||
    key === "courseabstract" ||
    key === "overview" ||
    key === "courseoverview" ||
    (key.includes("course") && key.includes("description"));
  if (descMatch) return course.courseDescription ?? "";

  if (key === "semester") return semester ?? "";

  if (
    key === "academicyear" ||
    key === "schoolyear" ||
    key === "schyear"
  )
    return academicYear ?? "";

  if (
    key === "yearlevel" ||
    key === "gradelevel" ||
    key === "studentyear" ||
    key === "yearlvl"
  )
    return meta.yearLevel === undefined || meta.yearLevel === null
      ? ""
      : String(meta.yearLevel);

  const programMatch =
    key === "program" ||
    key === "programs" ||
    key === "programname" ||
    key === "degreeprogram" ||
    key === "courseprogram" ||
    (key.includes("program") && key.includes("name"));
  if (programMatch) {
    const programs = meta.programs ?? [];
    return programs.map((p) => p.name).join(", ");
  }

  return undefined;
}

/** Detect metadata placeholders when course context is unavailable (e.g. sidebar section list). */
export function matchesCourseMetadataVariableName(name: string): boolean {
  return (
    inferCourseMetadataByVariableName(name, {
      course: {
        title: " ",
        courseCode: " ",
        units: 1,
        courseDescription: " ",
      },
      programs: [{ name: " " }],
      academicYear: " ",
      semester: " ",
      yearLevel: 1,
    }) !== undefined
  );
}

/** Source-of-truth / syllabus metadata variables — not initial landing targets. */
export function isDraftLandingExcludedSection(
  section: EditableSyllabusSection,
): boolean {
  if (section.kind !== "variable") return false;

  const candidates = [section.id, section.field.name, section.label];
  if (candidates.some((n) => matchesCourseMetadataVariableName(n))) return true;

  const blob = normalizedMetaKey(candidates.join(" "));
  if (blob.includes("instructoremail")) return true;
  if (blob.includes("instructor") && blob.includes("email")) return true;

  return false;
}

export function isCourseMetadataLikeVariable(
  name: string,
  meta: {
    course?: {
      courseCode?: string;
      title?: string;
      units?: number;
      courseDescription?: string | null;
      programs?: { name: string }[];
    };
    academicYear?: string;
    semester?: string;
    yearLevel?: number;
  },
): boolean {
  if (COURSE_METADATA_FIELDS.has(name)) return true;
  if (!meta.course) return matchesCourseMetadataVariableName(name);
  return inferCourseMetadataByVariableName(name, meta) !== undefined;
}
