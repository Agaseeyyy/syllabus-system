"use client";

import { useEffect, useRef, useCallback } from "react";
import type { Path, UseFormReturn } from "react-hook-form";

import {
  updateSyllabus,
  updateSyllabusField,
  type UpdateSyllabusFieldResult,
  type UpdateSyllabusResult,
} from "@/modules/syllabus/actions/update-syllabus.action";
import {
  changedSectionKeys,
  sectionEquals,
} from "@/modules/syllabus/utils/save-reconcile";
import type {
  SyllabusContents,
  SyllabusDraftFormValues,
} from "@/modules/syllabus/types/syllabus";

export type UseAutoSaveOptions = {
  expectedUpdatedAt?: string;
  standardsRevision?: string;
  onSaveSuccess?: (result: { updatedAt?: string; contents?: SyllabusContents }) => void;
  // Synchronous autosave pause shared with the AI apply flow. A ref (not state)
  // so the pause is visible the instant apply begins, with no effect-render lag.
  pausedRef?: { current: boolean };
};

export type AutoSaveFlushResult = UpdateSyllabusResult | UpdateSyllabusFieldResult;

function contentsPath(fieldKey: string): Path<SyllabusDraftFormValues> {
  return `contents.${fieldKey}` as Path<SyllabusDraftFormValues>;
}

export function useAutoSave(
  form: UseFormReturn<SyllabusDraftFormValues>,
  syllabusId: string,
  normalizeContents: (contents: SyllabusContents) => SyllabusContents,
  disabled = false,
  activeFieldKey?: string | null,
  options?: UseAutoSaveOptions,
) {
  const previousFieldKeyRef = useRef<string | null>(activeFieldKey ?? null);
  const isSavingRef = useRef(false);
  const inflightPromiseRef = useRef<Promise<unknown> | null>(null);
  const versionRef = useRef(options?.expectedUpdatedAt);
  const renderedVersionRef = useRef(options?.expectedUpdatedAt);
  if (renderedVersionRef.current !== options?.expectedUpdatedAt) {
    versionRef.current = options?.expectedUpdatedAt;
    renderedVersionRef.current = options?.expectedUpdatedAt;
  }

  // Latest options without re-binding flushSave every render (onSaveSuccess etc.).
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const drainInflightSaves = useCallback(async () => {
    while (isSavingRef.current || inflightPromiseRef.current) {
      if (inflightPromiseRef.current) {
        try {
          await inflightPromiseRef.current;
        } catch {
          // ignore rejection during drain
        }
      } else {
        await new Promise((r) => setTimeout(r, 20));
      }
    }
    return versionRef.current;
  }, []);

  const flushSave = useCallback(
    async (
      fieldKeyToSave?: string | null,
      expectedUpdatedAtOverride?: string,
      // Explicit saves (AI pre-generation / pre-accept flush) bypass the pause
      // gate and read-only disable, but still honour the single-flight guard.
      force = false,
    ): Promise<AutoSaveFlushResult | null> => {
      const paused = optionsRef.current?.pausedRef?.current ?? false;
      if (!force && (disabled || paused)) return null;
      if (isSavingRef.current) return null;

      const opts = optionsRef.current;
      const expectedUpdatedAt = expectedUpdatedAtOverride ?? versionRef.current;
      // No trusted baseline (e.g. the transient fallback draft): refuse to write
      // rather than issue an unchecked save that could clobber a newer revision.
      if (!expectedUpdatedAt) return null;
      // Explicit whole-draft saves also persist server metadata removal when
      // the normalized authored form is otherwise clean (repository revisions).
      if (!form.formState.isDirty && !(force && fieldKeyToSave === null)) return null;

      // null → explicit whole-draft flush; undefined → fall back to the active field.
      const targetField =
        fieldKeyToSave === null ? null : (fieldKeyToSave ?? activeFieldKey ?? null);
      const submittedContents = structuredClone(normalizeContents(form.getValues().contents));

      isSavingRef.current = true;
      const savePromise = (async (): Promise<AutoSaveFlushResult> => {
        try {
          if (targetField && submittedContents[targetField] !== undefined) {
            const submittedValue = submittedContents[targetField];
            const result = await updateSyllabusField(syllabusId, targetField, submittedValue, {
              expectedUpdatedAt,
              standardsRevision: opts?.standardsRevision,
            });
            if (result.ok) {
              if (result.updatedAt) versionRef.current = result.updatedAt;
              if (result.updatedAt) opts?.onSaveSuccess?.({ updatedAt: result.updatedAt });
              const canonicalValue = (result.value !== undefined ? result.value : submittedValue) as SyllabusContents[string];
              const latestValue = form.getValues().contents[targetField];
              if (sectionEquals(latestValue, submittedValue)) {
                // Saved with no concurrent edit: clear only this field's dirty flag,
                // leaving unsaved sibling fields untouched.
                form.resetField(contentsPath(targetField), { defaultValue: canonicalValue });
              } else {
                // Edited while the save was in flight: keep the newer local value and
                // advance its saved baseline before restoring the pending edit.
                form.resetField(contentsPath(targetField), { defaultValue: canonicalValue });
                form.setValue(contentsPath(targetField), latestValue, { shouldDirty: true });
              }
            }
            return result;
          }

          const result = await updateSyllabus(syllabusId, submittedContents, {
            expectedUpdatedAt,
            standardsRevision: opts?.standardsRevision,
          });
          if (result.ok) {
            if (result.updatedAt) versionRef.current = result.updatedAt;
            const canonical = (result.contents ?? submittedContents) as SyllabusContents;
            if (result.updatedAt) opts?.onSaveSuccess?.({ updatedAt: result.updatedAt, contents: canonical });
            // Snapshot the user's state (incl. edits typed after capture) BEFORE
            // resetting the baseline, then re-apply only those post-capture sections.
            const latestContents = normalizeContents(form.getValues().contents);
            const changedKeys = changedSectionKeys(submittedContents, latestContents);
            form.reset({ contents: canonical });
            for (const key of changedKeys) {
              form.setValue(contentsPath(key), latestContents[key], { shouldDirty: true });
            }
          }
          return result;
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : "Auto-save failed.",
          };
        } finally {
          isSavingRef.current = false;
          inflightPromiseRef.current = null;
        }
      })();

      inflightPromiseRef.current = savePromise;
      return savePromise;
    },
    [form, syllabusId, normalizeContents, disabled, activeFieldKey],
  );

  // Flush save whenever active section/field changes (Save-on-Blur/Switch).
  useEffect(() => {
    const prev = previousFieldKeyRef.current;
    const paused = options?.pausedRef?.current ?? false;
    if (prev && prev !== activeFieldKey && form.formState.isDirty && !disabled && !paused) {
      void flushSave(prev);
    }
    previousFieldKeyRef.current = activeFieldKey ?? null;
  }, [activeFieldKey, flushSave, form.formState.isDirty, disabled, options]);

  // Save on tab close / reload via keepalive fetch.
  // Channel 2 (client REST) by design: a keepalive fire-and-forget PATCH during
  // unload cannot be a Server Action — actions dispatch sequentially per client
  // and cannot be aborted or guaranteed past page teardown.
  useEffect(() => {
    const handleBeforeUnload = () => {
      const paused = options?.pausedRef?.current ?? false;
      if (!form.formState.isDirty || !activeFieldKey || disabled || paused) return;
      const expectedUpdatedAt = versionRef.current;
      if (!expectedUpdatedAt) return;
      const allContents = normalizeContents(form.getValues().contents);
      const val = allContents[activeFieldKey];
      if (val !== undefined) {
        try {
          fetch(`/api/v1/syllabus/${syllabusId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              fieldKey: activeFieldKey,
              value: val,
              expectedUpdatedAt,
              baseUpdatedAt: expectedUpdatedAt,
              ...(options?.standardsRevision ? { standardsRevision: options.standardsRevision } : {}),
            }),
            keepalive: true,
          }).catch(() => {});
        } catch (_) {}
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [form, syllabusId, activeFieldKey, normalizeContents, disabled, options]);

  return { flushSave, drainInflightSaves, isSaving: () => isSavingRef.current };
}
