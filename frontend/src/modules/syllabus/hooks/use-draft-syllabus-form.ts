"use client";

import { useCallback, useMemo } from "react";
import { useForm, useWatch } from "react-hook-form";

import { normalizeDraftContents } from "@/modules/syllabus/lib/helpers/syllabus-contents";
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
