"use client";

import { useCallback, useMemo, useEffect, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { getTopicContentField, TOPIC_ROW_ID, TOPIC_SDG_IDS } from "@syllabus-system/shared";

import { normalizeDraftContents } from "@/modules/syllabus/utils/syllabus-contents";
import { isLoopFieldReadOnly } from "@/modules/syllabus/utils/syllabus-sections";
import type {
  SyllabusContents,
  SyllabusDraft,
} from "@/modules/syllabus/types/syllabus";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";

export function useDraftSyllabusForm(syllabi: SyllabusDraft) {
  const structure = syllabi.template.structure;
  const defaultValues = useMemo<SyllabusDraftFormValues>(
    () => ({
      contents: normalizeDraftContents({
        contents: syllabi.contents,
        structure,
        course: syllabi.course,
        academicYear: syllabi.academicYear,
        semester: syllabi.semester,
        yearLevel: syllabi.yearLevel,
      }),
    }),
    [structure, syllabi.contents, syllabi.course, syllabi.academicYear, syllabi.semester, syllabi.yearLevel],
  );
  const form = useForm<SyllabusDraftFormValues>({ defaultValues, mode: "onChange" });
  const previousRows = useRef(syllabi.standardsSnapshot?.rowIdentities);
  useEffect(() => {
    if (!syllabi.standardsRevision) return;
    const current = form.getValues("contents");
    const managedLoops: SyllabusContents = {};
    for (const loop of structure.loops ?? []) {
      const fields = loop.fields ?? [];
      if (!loop.valueSource && !fields.some((field) => field.valueSource)) continue;
      const serverRows = defaultValues.contents[loop.name];
      if (!Array.isArray(serverRows)) continue;
      const currentRows = current[loop.name];
      const oldIds = previousRows.current?.[loop.name];
      const newIds = syllabi.standardsSnapshot?.rowIdentities?.[loop.name];
      managedLoops[loop.name] = serverRows.map((row, index) => {
        const oldIndex = row[TOPIC_ROW_ID] && Array.isArray(currentRows)
          ? currentRows.findIndex(currentRow => currentRow[TOPIC_ROW_ID] === row[TOPIC_ROW_ID])
          : newIds && oldIds ? oldIds.indexOf(newIds[index]) : index;
        const oldRow = Array.isArray(currentRows) ? currentRows[oldIndex] : undefined;
        if (!oldRow) return row;
        const merged = { ...row };
        for (const field of fields) {
          const managed = isLoopFieldReadOnly(loop, field);
          if (!managed && form.getFieldState(`contents.${loop.name}.${oldIndex}.${field.name}` as `contents.${string}`).isDirty) merged[field.name] = oldRow[field.name];
        }
        if (getTopicContentField(loop) && form.getFieldState(`contents.${loop.name}.${oldIndex}.${TOPIC_SDG_IDS}` as `contents.${string}`).isDirty) {
          merged[TOPIC_SDG_IDS] = oldRow[TOPIC_SDG_IDS] ?? "[]";
        }
        return merged;
      });
    }
    form.reset(defaultValues, { keepDirtyValues: true });
    for (const variable of structure.variables ?? []) {
      if (variable.valueSource && variable.valueSource !== "user") form.setValue(`contents.${variable.name}`, defaultValues.contents[variable.name] ?? "", { shouldDirty: false });
    }
    // Recalculate dirty paths after rows move; the previous numeric indexes no longer
    // identify the same authored cells after an outcome is removed or reordered.
    for (const [name, rows] of Object.entries(managedLoops)) form.setValue(`contents.${name}`, rows, { shouldDirty: true });
    previousRows.current = syllabi.standardsSnapshot?.rowIdentities;
  }, [defaultValues, form, structure, syllabi.standardsRevision, syllabi.standardsSnapshot]);
  const watchedContents =
    (useWatch({ control: form.control, name: "contents" }) as SyllabusContents | undefined) ??
    defaultValues.contents;
  const normalizeContentsForTemplate = useCallback(
    (contents: SyllabusContents) =>
      normalizeDraftContents({
        contents,
        structure,
        course: syllabi.course,
        academicYear: syllabi.academicYear,
        semester: syllabi.semester,
        yearLevel: syllabi.yearLevel,
      }),
    [structure, syllabi.course, syllabi.academicYear, syllabi.semester, syllabi.yearLevel],
  );
  return { form, watchedContents, normalizeContentsForTemplate };
}
