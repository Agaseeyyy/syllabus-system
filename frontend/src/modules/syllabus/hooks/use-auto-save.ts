"use client";

import { useEffect, useRef, useCallback } from "react";
import type { UseFormReturn } from "react-hook-form";

import { updateSyllabus, updateSyllabusField } from "@/modules/syllabus/actions/update-syllabus.action";
import type { SyllabusContents, SyllabusDraftFormValues } from "@/modules/syllabus/types/syllabus";

export function useAutoSave(
  form: UseFormReturn<SyllabusDraftFormValues>,
  syllabusId: string,
  normalizeContents: (contents: SyllabusContents) => SyllabusContents,
  delayMs = 4000,
  disabled = false,
  activeFieldKey?: string | null,
) {
  const previousFieldKeyRef = useRef<string | null>(activeFieldKey ?? null);
  const isSavingRef = useRef(false);

  const flushSave = useCallback(
    async (fieldKeyToSave?: string | null) => {
      if (disabled || isSavingRef.current || !form.formState.isDirty) return;

      const targetField = fieldKeyToSave ?? activeFieldKey;
      const allContents = normalizeContents(form.getValues().contents);

      isSavingRef.current = true;
      try {
        if (targetField && allContents[targetField] !== undefined) {
          const result = await updateSyllabusField(
            syllabusId,
            targetField,
            allContents[targetField],
          );
          if (result.ok) form.reset(form.getValues());
        } else {
          const result = await updateSyllabus(syllabusId, allContents);
          if (result.ok) form.reset(form.getValues());
        }
      } catch (_) {
      } finally {
        isSavingRef.current = false;
      }
    },
    [form, syllabusId, normalizeContents, disabled, activeFieldKey],
  );

  // Flush save whenever active section/field changes (Save-on-Blur/Switch)
  useEffect(() => {
    const prev = previousFieldKeyRef.current;
    if (prev && prev !== activeFieldKey && form.formState.isDirty) {
      flushSave(prev);
    }
    previousFieldKeyRef.current = activeFieldKey ?? null;
  }, [activeFieldKey, flushSave, form.formState.isDirty]);

  // Fallback idle timer while actively typing within the same field
  useEffect(() => {
    if (disabled || !form.formState.isDirty) return;

    const timer = setTimeout(() => {
      flushSave(activeFieldKey);
    }, delayMs);

    return () => clearTimeout(timer);
  }, [form.formState.isDirty, disabled, delayMs, activeFieldKey, flushSave]);

  // Save on tab close / reload via keepalive fetch
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (!form.formState.isDirty || !activeFieldKey) return;
      const allContents = normalizeContents(form.getValues().contents);
      const val = allContents[activeFieldKey];
      if (val !== undefined) {
        try {
          fetch(`/api/v1/syllabus/${syllabusId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fieldKey: activeFieldKey, value: val }),
            keepalive: true,
          }).catch(() => {});
        } catch (_) {}
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [form, syllabusId, activeFieldKey, normalizeContents]);

  return { flushSave };
}
