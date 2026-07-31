"use client";

import { useEffect } from "react";
import type { UseFormReturn } from "react-hook-form";

import { updateSyllabus } from "@/modules/syllabus/actions/update-syllabus.action";
import type { SyllabusContents, SyllabusDraftFormValues } from "@/modules/syllabus/types/syllabus";

export function useAutoSave(
  form: UseFormReturn<SyllabusDraftFormValues>,
  syllabusId: string,
  normalizeContents: (contents: SyllabusContents) => SyllabusContents,
  delayMs = 3000,
) {
  const isDirty = form.formState.isDirty;

  useEffect(() => {
    if (!isDirty) return;
    const timer = setTimeout(async () => {
      const contents = normalizeContents(form.getValues().contents);
      const result = await updateSyllabus(syllabusId, contents);
      if (result.ok) form.reset(form.getValues());
    }, delayMs);
    return () => clearTimeout(timer);
  }, [isDirty, form, syllabusId, normalizeContents, delayMs]);
}
