import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import type {
  SectionProgress,
  SyllabusContents,
  SyllabusLoopRow,
  TemplateLoop,
  TemplateStructure,
} from "@/modules/syllabus/types/syllabus";
import { toSafeHeaderCase } from "@/shared/lib/utils";

/** Loops expanded to an exact row count in the draft editor (none by default). */
export const FIXED_LOOP_LENGTHS: Record<string, number> = {};

export const MIN_LOOP_LENGTHS: Record<string, number> = {
};

/** Optional upper bound on rows per loop (draft normalize + editor). */
export const MAX_LOOP_LENGTHS: Record<string, number> = {};

export const NORMAL_ROW_TYPE = "normal";
export const CARE_WEEK_ROW_TYPE = "care_week";
export const ROW_TYPE_FIELD = "row_type";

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

export function supportsCareWeekRows(loop: TemplateLoop) {
  return (
    loop.fields?.some((field) => field.name === "show_care_week") ?? false
  );
}

function normalizedMetaKey(name: string) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/[\s_-]/g, "");
}

function inferCourseMetadataByVariableName(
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
    const programs = course.programs ?? [];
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
        programs: [{ name: " " }],
      },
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

function isCourseMetadataLikeVariable(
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
        label: toSafeHeaderCase(field.name),
        kind: "variable" as const,
        field,
        readOnly: !!field.locked,
      })) ?? [];

  const loopSections =
    structure.loops?.flatMap((loop) => {
      const fields = getEditableLoopFields(loop);
      if (fields.length === 0) return [];

      const fieldNames = fields.map((field) => field.name);

      return [
        {
          id: loop.name,
          label: toSafeHeaderCase(loop.name),
          kind: "loop" as const,
          fields,
          supportsCareWeek: supportsCareWeekRows(loop),
          fixedLength: FIXED_LOOP_LENGTHS[loop.name],
          minLength: MIN_LOOP_LENGTHS[loop.name],
          maxLength: MAX_LOOP_LENGTHS[loop.name],
          hideAddRow: isCurriculumPoCoMatrixLoop(loop.name, fieldNames),
        },
      ];
    }) ?? [];

  return [...variableSections, ...loopSections];
}

export function getEditableLoopFields(loop: TemplateLoop) {
  return (
    loop.fields?.filter(
      (field) => !field.locked && !isTemplateControlField(field.name),
    ) ?? []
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
    if (
      variable.locked &&
      !isCourseMetadataLikeVariable(variable.name, metaCtx)
    ) {
      continue;
    }
    normalized[variable.name] = toStringValue(contents[variable.name]);
  }

  for (const loop of structure.loops ?? []) {
    const editableFields = getEditableLoopFields(loop);
    if (editableFields.length === 0) continue;

    const rows = Array.isArray(contents[loop.name])
      ? (contents[loop.name] as unknown[])
      : [];

    const normalizedRows = rows.map((row) =>
      normalizeLoopRow(
        row,
        editableFields.map((field) => field.name),
        supportsCareWeekRows(loop),
      ),
    );

    const fieldNames = editableFields.map((field) => field.name);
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

function normalizeTemplateFieldKey(name: string) {
  return String(name ?? "")
    .toLowerCase()
    .replace(/_/g, "");
}

/** Curriculum map loops use one logical row (multiline PO / CO cells). */
export function isCurriculumPoCoMatrixLoop(
  loopName: string,
  fieldNames: string[],
): boolean {
  if (!normalizeTemplateFieldKey(loopName).includes("curriculum")) return false;
  const keys = new Set(fieldNames.map((n) => normalizeTemplateFieldKey(n)));
  return keys.has("po") && keys.has("co");
}

/**
 * PO/CO curriculum map loops are stored as an array in JSON (AI, imports),
 * but edited as one row with newline-separated PO and CO columns so the draft UI
 * does not paginate one matrix row per outcome pair.
 */
export function collapseCurriculumPoCoLoopRows(
  loopName: string,
  rows: SyllabusLoopRow[],
  fieldNames: string[],
): SyllabusLoopRow[] {
  if (rows.length <= 1) return rows;

  if (!isCurriculumPoCoMatrixLoop(loopName, fieldNames)) return rows;

  const poKey = fieldNames.find((n) => normalizeTemplateFieldKey(n) === "po");
  const coKey = fieldNames.find((n) => normalizeTemplateFieldKey(n) === "co");
  if (!poKey || !coKey) return rows;

  const poParts = rows
    .map((r) => toStringValue(r[poKey]).trim())
    .filter(Boolean);
  const coParts = rows
    .map((r) => toStringValue(r[coKey]).trim())
    .filter(Boolean);

  const merged = buildEmptyLoopRow(fieldNames);
  merged[poKey] = poParts.join("\n\n");
  merged[coKey] = coParts.join("\n\n");

  return [merged];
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

function toStringValue(value: unknown) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  return String(value);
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

  let next = Object.fromEntries(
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
