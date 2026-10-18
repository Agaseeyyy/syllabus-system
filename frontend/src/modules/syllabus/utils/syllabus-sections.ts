import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import { isEditableAutofillField, getTopicContentField } from "@syllabus-system/shared";
import type {
  SectionProgress,
  SyllabusContents,
  SyllabusLoopRow,
  TemplateField,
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
import {
  COURSE_METADATA_FIELDS,
  matchesCourseMetadataVariableName,
} from "@/modules/syllabus/utils/course-metadata";
import { isCurriculumPoCoMatrixLoop } from "@/modules/syllabus/utils/curriculum-matrix";
import { supportsCareWeekRows } from "@/modules/syllabus/utils/syllabus-contents";
import { toSafeHeaderCase } from "@/shared/utils/utils";

function isTemplateControlField(name: string) {
  return String(name ?? "").startsWith("show_");
}

export function isLoopFieldReadOnly(loop: TemplateLoop, field: TemplateField) {
  if (isEditableAutofillField(field)) return false;
  if (field.valueSource === "choice") return false;
  if (field.valueSource) return field.valueSource !== "user";
  if (loop.valueSource === "grading" || loop.valueSource === "template") return true;
  if (loop.valueSource === "program" &&
    (field.binding === "program_outcomes" || field.binding === "program_indicators")) return true;
  return !!field.locked;
}

export function getEditableLoopFields(loop: TemplateLoop) {
  return (
    loop.fields?.filter(
      (field) => !isLoopFieldReadOnly(loop, field) && !isTemplateControlField(field.name),
    ) ?? []
  );
}

export function getEditableSections(
  structure: TemplateStructure,
): EditableSyllabusSection[] {
  const variableSections =
    structure.variables
      ?.filter(
        (field) =>
          !field.locked ||
          !!field.valueSource ||
          COURSE_METADATA_FIELDS.has(field.name) ||
          matchesCourseMetadataVariableName(field.name),
      )
      .map((field) => ({
        id: field.name,
        label: field.label || toSafeHeaderCase(field.name),
        kind: "variable" as const,
        field,
        readOnly: !isEditableAutofillField(field) && (field.valueSource ? field.valueSource !== "user" : !!field.locked),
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
      const hasEditableField = allFields.some((field) => !field.locked) || !!loop.valueSource || allFields.some((field) => !!field.valueSource);
      if (!hasEditableField) return [];

      // WHY: creation-aware anchoring so matrix matches selected POs
      const isSingleRowMatrix = isCurriculumPoCoMatrixLoop(loop);
      const gradingLength = (loop.binding === "grading_system" || loop.valueSource === "calendar")
        ? (loop.templateRows ?? loop.exampleRows)?.length
        : undefined;

      return [
        {
          id: loop.name,
          label: loop.label || toSafeHeaderCase(loop.name),
          kind: "loop" as const,
          topicContentField: getTopicContentField(loop)?.name,
          requirementPeriodContinuations: loop.requirementPeriodContinuations,
          fields: allFields.map((field) => ({ ...field, locked: isLoopFieldReadOnly(loop, field) })),
          supportsCareWeek: supportsCareWeekRows(loop),
          sectionTitle: (loop.source as { sectionTitle?: string } | undefined)?.sectionTitle,
          fixedLength: gradingLength ?? FIXED_LOOP_LENGTHS[loop.name],
          minLength: MIN_LOOP_LENGTHS[loop.name] ?? 1,
          maxLength: gradingLength ?? MAX_LOOP_LENGTHS[loop.name],
          hideAddRow: isSingleRowMatrix || (!!loop.valueSource && loop.valueSource !== "user"),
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
    if (section.field.valueSource === "choice" && !section.field.required) return { completed: 1, total: 1, status: "done" };
    const completed = isFilled(contents[section.id]) ? 1 : 0;
    return toProgress(completed, 1);
  }

  if (section.fields.every((field) => field.locked)) return { completed: 1, total: 1, status: "done" };

  const rows = Array.isArray(contents[section.id])
    ? (contents[section.id] as SyllabusLoopRow[])
    : [];
  const total = Math.max(
    1,
    rows.reduce((count, row) => count + getVisibleFields(section, row).length, 0),
  );
  const completed = rows.reduce((count, row, rowIndex) => {
    return (
      count +
      getVisibleFields(section, row).filter((field) => isFilled(row[field.name]) ||
        field.binding === "requirement_period" && section.requirementPeriodContinuations?.[rowIndex] === true)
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
    return section.fields.filter((field) => field.name === "duration" && !field.locked);
  }

  return section.fields.filter((field) => !field.locked && !isTemplateControlField(field.name));
}

function isFilled(value: unknown) {
  if (typeof value !== "string") return Boolean(value);
  const text = value.replace(/<[^>]*>/g, "").replace(/&nbsp;|\u00a0/g, " ").trim();
  return text.length > 0;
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
