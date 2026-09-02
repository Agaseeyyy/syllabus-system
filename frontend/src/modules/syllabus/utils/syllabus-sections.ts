import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type {
  SectionProgress,
  SyllabusContents,
  SyllabusLoopRow,
  TemplateLoop,
  TemplateStructure,
} from "@/modules/syllabus/types/syllabus";
import {
  CARE_WEEK_ROW_TYPE,
  FIXED_LOOP_LENGTHS,
  MAX_LOOP_LENGTHS,
  MIN_LOOP_LENGTHS,
  ROW_TYPE_FIELD,
} from "@/modules/syllabus/lib/constants";
import { isCurriculumPoCoMatrixLoop } from "@/modules/syllabus/utils/curriculum-matrix";
import { supportsCareWeekRows } from "@/modules/syllabus/utils/syllabus-contents";
import { isAnchorBasedLoop } from "@/modules/syllabus/utils/anchor-detection";
import { toSafeHeaderCase } from "@/shared/utils/utils";

const COURSE_METADATA_FIELDS = new Set([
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

function isTemplateControlField(name: string) {
  return String(name ?? "").startsWith("show_");
}

export function getEditableLoopFields(loop: TemplateLoop) {
  return (
    loop.fields?.filter(
      (field) => !field.locked && !isTemplateControlField(field.name),
    ) ?? []
  );
}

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
  const { course, academicYear, semester, yearLevel } = meta;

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
function matchesCourseMetadataVariableName(name: string): boolean {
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

export function getEditableSections(
  structure: TemplateStructure,
): EditableSyllabusSection[] {
  const variableSections =
    structure.variables
      ?.filter(
        (field) =>
          !field.locked ||
          COURSE_METADATA_FIELDS.has(field.name) ||
          matchesCourseMetadataVariableName(field.name),
      )
      .map((field) => ({
        id: field.name,
        label: field.label || toSafeHeaderCase(field.name),
        kind: "variable" as const,
        field,
        readOnly: !!field.locked,
        sectionTitle: (field.source as { sectionTitle?: string } | undefined)?.sectionTitle,
        aiConfig: field.aiConfig,
      })) ?? [];

  const loopSections =
    structure.loops?.flatMap((loop) => {
      const allFields =
        loop.fields?.filter(
          (field) => !isTemplateControlField(field.name),
        ) ?? [];
      if (allFields.length === 0) return [];
      const hasEditableField = allFields.some((field) => !field.locked);
      if (!hasEditableField) return [];

      const fieldNames = allFields.map((field) => field.name);
      // WHY: creation-aware anchoring so matrix matches selected POs
      const isAnchored = isAnchorBasedLoop(loop as unknown as TemplateLoop);
      const rowSpan = (loop.source as { rowSpan?: number } | undefined)?.rowSpan;

      return [
        {
          id: loop.name,
          label: loop.label || toSafeHeaderCase(loop.name),
          kind: "loop" as const,
          fields: allFields,
          supportsCareWeek: supportsCareWeekRows(loop),
          sectionTitle: (loop.source as { sectionTitle?: string } | undefined)?.sectionTitle,
          fixedLength: FIXED_LOOP_LENGTHS[loop.name],
          minLength: isAnchored ? (MIN_LOOP_LENGTHS[loop.name] ?? 1) : (rowSpan ?? MIN_LOOP_LENGTHS[loop.name]),
          maxLength: isAnchored ? (MAX_LOOP_LENGTHS[loop.name] ?? 12) : (rowSpan ?? MAX_LOOP_LENGTHS[loop.name]),
          hideAddRow: isAnchored ? false : isCurriculumPoCoMatrixLoop(loop.name, fieldNames, loop.binding) || rowSpan !== undefined,
          aiConfig: loop.aiConfig,
        },
      ];
    }) ?? [];

  const allSections = [...variableSections, ...loopSections];
  // Prefer the backend's document-order sequence so the editor renders sections
  // in template order (loops interleave with variables) rather than variables
  // first + loops last.
  if (Array.isArray(structure.sectionOrder) && structure.sectionOrder.length > 0) {
    const orderMap = new Map(
      structure.sectionOrder.map((id: string, index: number) => [id, index]),
    );
    allSections.sort((a, b) => {
      const ia = orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const ib = orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return ia - ib;
    });
  }
  return allSections;
}

export function getSectionProgress(
  section: EditableSyllabusSection,
  contents: SyllabusContents,
): SectionProgress {
  if (section.kind === "variable") {
    const completed = isFilled(contents[section.id]) ? 1 : 0;
    return toProgress(completed, 1);
  }

  const rows = Array.isArray(contents[section.id])
    ? (contents[section.id] as SyllabusLoopRow[])
    : [];
  const total = Math.max(
    1,
    rows.reduce((count, row) => count + getVisibleFields(section, row).length, 0),
  );
  const completed = rows.reduce((count, row) => {
    return (
      count +
      getVisibleFields(section, row).filter((field) => isFilled(row[field.name]))
        .length
    );
  }, 0);

  return toProgress(completed, total);
}

function getVisibleFields(
  section: Extract<EditableSyllabusSection, { kind: "loop" }>,
  row: SyllabusLoopRow,
) {
  if (
    section.supportsCareWeek &&
    row[ROW_TYPE_FIELD] === CARE_WEEK_ROW_TYPE
  ) {
    return section.fields.filter((field) => field.name === "duration");
  }

  return section.fields;
}

function isFilled(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

function toProgress(completed: number, total: number): SectionProgress {
  if (completed === 0) {
    return { completed, total, status: "empty" };
  }

  if (completed >= total) {
    return { completed, total, status: "done" };
  }

  return { completed, total, status: "active" };
}
