import type { SyllabusContents, SyllabusLoopRow, TemplateLoop, TemplateStructure } from "@/modules/syllabus/types/syllabus";
import {
  CARE_WEEK_ROW_TYPE,
  FIXED_LOOP_LENGTHS,
  MAX_LOOP_LENGTHS,
  MIN_LOOP_LENGTHS,
  NORMAL_ROW_TYPE,
  ROW_TYPE_FIELD,
} from "@/modules/syllabus/lib/constants";
import { collapseCurriculumPoCoLoopRows } from "@/modules/syllabus/utils/curriculum-matrix";
import {
  getEditableLoopFields,
  isCourseMetadataLikeVariable,
  inferCourseMetadataByVariableName,
} from "@/modules/syllabus/utils/syllabus-sections";

export function supportsCareWeekRows(loop: TemplateLoop) {
  return (
    loop.fields?.some((field) => field.name === "show_care_week") ?? false
  );
}

export function normalizeDraftContents({
  contents,
  structure,
  course,
  academicYear,
  semester,
  yearLevel,
}: {
  contents: Record<string, unknown>;
  structure: TemplateStructure;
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
}): SyllabusContents {
  const normalized: SyllabusContents = {};

  const metaCtx = {
    course,
    academicYear,
    semester,
    yearLevel,
  };

  for (const variable of structure.variables ?? []) {
    normalized[variable.name] = toStringValue(contents[variable.name]);
  }

  for (const loop of structure.loops ?? []) {
    const allFields = loop.fields ?? [];
    if (allFields.length === 0) continue;

    const rows = Array.isArray(contents[loop.name])
      ? (contents[loop.name] as unknown[])
      : [];

    const allFieldNames = allFields.map((f) => f.name);
    const editableFieldNames = allFields
      .filter((f) => !f.locked && !f.name.startsWith("show_"))
      .map((f) => f.name);

    const normalizedRows = rows.map((row) =>
      normalizeLoopRow(
        row,
        allFieldNames,
        supportsCareWeekRows(loop),
      ),
    );

    const fieldNames = editableFieldNames;
    const emptyRowOptions = supportsCareWeekRows(loop)
      ? { rowType: NORMAL_ROW_TYPE }
      : undefined;
    const collapsedRows = collapseCurriculumPoCoLoopRows(
      loop.name,
      normalizedRows,
      fieldNames,
    );

    const fixedLength = FIXED_LOOP_LENGTHS[loop.name];
    const minLength = MIN_LOOP_LENGTHS[loop.name];
    const maxLength = MAX_LOOP_LENGTHS[loop.name];

    if (typeof fixedLength === "number") {
      normalized[loop.name] = resizeRows(
        collapsedRows,
        fixedLength,
        fieldNames,
        emptyRowOptions,
      );
      continue;
    }

    let nextRows =
      typeof minLength === "number"
        ? padRows(collapsedRows, minLength, fieldNames, emptyRowOptions)
        : collapsedRows;

    if (typeof maxLength === "number" && nextRows.length > maxLength) {
      nextRows = nextRows.slice(0, maxLength);
    }

    normalized[loop.name] = nextRows;
  }

  return populateCourseMetadata({
    contents: normalized,
    structure,
    course,
    academicYear,
    semester,
    yearLevel,
  });
}

export function buildEmptyLoopRow(
  fieldNames: string[],
  options?: { rowType?: string },
): SyllabusLoopRow {
  const row = Object.fromEntries(fieldNames.map((name) => [name, ""]));
  if (options?.rowType) {
    row[ROW_TYPE_FIELD] = options.rowType;
  }
  return row;
}

function normalizeLoopRow(
  row: unknown,
  fieldNames: string[],
  preserveRowType = false,
): SyllabusLoopRow {
  const record =
    row && typeof row === "object" && !Array.isArray(row)
      ? (row as Record<string, unknown>)
      : {};

  const normalized = Object.fromEntries(
    fieldNames.map((fieldName) => [
      fieldName,
      toStringValue(record[fieldName]),
    ]),
  ) as SyllabusLoopRow;

  if (preserveRowType) {
    normalized[ROW_TYPE_FIELD] =
      record[ROW_TYPE_FIELD] === CARE_WEEK_ROW_TYPE
        ? CARE_WEEK_ROW_TYPE
        : NORMAL_ROW_TYPE;
  }

  if (Array.isArray(record.children)) {
    normalized.children = record.children;
  }

  return normalized;
}

function resizeRows(
  rows: SyllabusLoopRow[],
  length: number,
  fieldNames: string[],
  emptyRowOptions?: { rowType?: string },
) {
  const resized = rows.slice(0, length);
  while (resized.length < length) {
    resized.push(buildEmptyLoopRow(fieldNames, emptyRowOptions));
  }
  return resized;
}

function padRows(
  rows: SyllabusLoopRow[],
  minLength: number,
  fieldNames: string[],
  emptyRowOptions?: { rowType?: string },
) {
  if (rows.length >= minLength) return rows;
  return resizeRows(rows, minLength, fieldNames, emptyRowOptions);
}

export function toStringValue(value: unknown) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  return String(value);
}

function populateCourseMetadata({
  contents,
  structure,
  course,
  academicYear,
  semester,
  yearLevel,
}: {
  contents: SyllabusContents;
  structure: TemplateStructure;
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
}): SyllabusContents {
  if (!course) return contents;

  const metaCtx = { course, academicYear, semester, yearLevel };

  const exactValues: Record<string, string> = {
    course_title: course.title ?? "",
    courseTitle: course.title ?? "",
    title: course.title ?? "",
    course_code: course.courseCode ?? "",
    courseCode: course.courseCode ?? "",
    code: course.courseCode ?? "",
    course_description: course.courseDescription ?? "",
    courseDescription: course.courseDescription ?? "",
    description: course.courseDescription ?? "",
    units:
      course.units === undefined || course.units === null
        ? ""
        : String(course.units),
    semester: semester ?? "",
    academic_year: academicYear ?? "",
    academicYear: academicYear ?? "",
    year_level:
      yearLevel === undefined || yearLevel === null ? "" : String(yearLevel),
    yearLevel:
      yearLevel === undefined || yearLevel === null ? "" : String(yearLevel),
    program_name:
      course.programs?.map((program) => program.name).join(", ") ?? "",
    programName:
      course.programs?.map((program) => program.name).join(", ") ?? "",
  };

  const next = Object.fromEntries(
    Object.entries(contents).map(([key, value]) => [
      key,
      typeof value === "string" &&
      value.trim() === "" &&
      Object.prototype.hasOwnProperty.call(exactValues, key)
        ? exactValues[key]
        : value,
    ]),
  ) as SyllabusContents;

  for (const variable of structure.variables ?? []) {
    const cur = next[variable.name];
    const empty =
      cur === undefined ||
      cur === null ||
      (typeof cur === "string" && !cur.trim());
    if (!empty) continue;
    const inferred = inferCourseMetadataByVariableName(variable.name, metaCtx);
    if (inferred !== undefined) {
      next[variable.name] = inferred;
    }
  }

  return next;
}
