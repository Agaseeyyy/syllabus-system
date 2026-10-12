"use client";

import { useCallback } from "react";
import type { Path, UseFormReturn } from "react-hook-form";

import type {
  SyllabusContents,
  SyllabusDraftFormValues,
} from "@/modules/syllabus/types/syllabus";

function contentsPath(fieldKey: string): Path<SyllabusDraftFormValues> {
  return `contents.${fieldKey}` as Path<SyllabusDraftFormValues>;
}

// Applies remote collaborative-save events to the editor without discarding the
// local user's unsaved work, and advances the concurrency baseline to the remote
// version. Extracted from the draft layout so the exact remote/local race is
// testable against real react-hook-form state.
export function useDraftSyllabusRemoteSync({
  form,
  onVersionChange,
}: {
  form: UseFormReturn<SyllabusDraftFormValues>;
  onVersionChange: (updatedAt: string) => void;
}) {
  const onRemoteUpdate = useCallback(
    (
      updatedContents: Record<string, unknown>,
      _updatedBy?: string,
      remoteUpdatedAt?: string,
    ) => {
      // Consume the remote version as the new baseline, then layer the user's
      // locally-dirty edits back on so a remote full save never wipes in-progress work.
      const local = form.getValues("contents");
      const dirtyKeys = Object.keys(local).filter(
        (key) => form.getFieldState(contentsPath(key)).isDirty,
      );
      if (remoteUpdatedAt) onVersionChange(remoteUpdatedAt);
      form.reset({ contents: updatedContents as unknown as SyllabusContents });
      for (const key of dirtyKeys) {
        form.setValue(contentsPath(key), local[key], { shouldDirty: true });
      }
    },
    [form, onVersionChange],
  );

  const onRemoteFieldUpdate = useCallback(
    (
      fieldKey: string,
      value: unknown,
      _updatedBy?: string,
      remoteUpdatedAt?: string,
    ) => {
      if (remoteUpdatedAt) onVersionChange(remoteUpdatedAt);
      const path = contentsPath(fieldKey);
      // Preserve a field the user is actively editing; only adopt remote when clean.
      if (!form.getFieldState(path).isDirty) {
        form.resetField(path, { defaultValue: value as SyllabusContents[string] });
      }
    },
    [form, onVersionChange],
  );

  return { onRemoteUpdate, onRemoteFieldUpdate };
}
