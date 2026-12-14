"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";

import {
  getPersistedSyllabusContents,
  updateSyllabus,
} from "@/modules/syllabus/actions/update-syllabus.action";
import type { AutoSaveFlushResult } from "@/modules/syllabus/hooks/use-auto-save";
import { downloadSyllabus } from "@/modules/syllabus/utils/download-syllabus";
import type { DownloadFormat } from "@/shared/types/download";
import type {
  SyllabusContents,
  SyllabusDraft,
} from "@/modules/syllabus/types/syllabus";
import type { SyllabusDraftFormValues } from "@/modules/syllabus/types/wizard";
import {
  createPdfCacheKey,
  fetchPdfBlob,
} from "@/shared/utils/pdf-cache";

export function useDraftSyllabusDraftActions({
  syllabi,
  form,
  watchedContents,
  normalizeContentsForTemplate,
  readOnly = false,
  currentUpdatedAt: externalUpdatedAt,
  onUpdatedAtChange,
  flushSave,
  drainInflightSaves,
}: {
  syllabi: SyllabusDraft;
  form: UseFormReturn<SyllabusDraftFormValues>;
  watchedContents: SyllabusContents;
  normalizeContentsForTemplate: (contents: SyllabusContents) => SyllabusContents;
  readOnly?: boolean;
  currentUpdatedAt?: string;
  onUpdatedAtChange?: (newUpdatedAt: string) => void;
  flushSave?: (
    fieldKey?: string | null,
    expectedUpdatedAt?: string,
    force?: boolean,
  ) => Promise<AutoSaveFlushResult | null>;
  drainInflightSaves?: () => Promise<string | void>;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<DownloadFormat | null>(null);
  // Staff export toggle: SDG/GAD/AI highlights are on by default and apply to
  // both the PDF preview render and every download format.
  const [includeAnnotations, setIncludeAnnotations] = useState(true);
  const currentUpdatedAtRef = useRef<string>(externalUpdatedAt ?? syllabi.updatedAt ?? "");

  useEffect(() => {
    if (externalUpdatedAt !== undefined) {
      currentUpdatedAtRef.current = externalUpdatedAt;
    }
  }, [externalUpdatedAt]);

  useEffect(() => () => {
    if (previewUrl) setTimeout(() => URL.revokeObjectURL(previewUrl), 2000);
  }, [previewUrl]);

  const handleSave = useCallback(
    async (_data: SyllabusDraftFormValues) => {
      if (readOnly) return;
      // Route the manual save through the shared autosave single-flight so it
      // cannot race a background autosave; flushSave reconciles edits typed
      // while the request is in flight onto the canonical baseline.
      if (drainInflightSaves) {
        const savedVersion = await drainInflightSaves();
        if (savedVersion) currentUpdatedAtRef.current = savedVersion;
      }
      // A 422 validation refusal happens before the write while autosave has
      // already persisted the draft: say so, then re-sync the form from the
      // persisted row so unsaved local edits stop presenting as lost work.
      const reportRefusal = async (
        result: { error?: string; isConflict?: boolean; status?: number },
        attempt: { version: string; contents: SyllabusContents },
      ) => {
        if (result.isConflict) {
          toast.error("The draft was modified by another session. Refresh before saving.");
          return;
        }
        if (result.status === 422) {
          toast.error("Draft saved up to the last autosave; the SDG selection still blocks this save.", {
            description: result.error,
          });
          const persisted = await getPersistedSyllabusContents(syllabi.id).catch(() => null);
          // Re-sync only if nothing moved during the round trip: a newer
          // save may have advanced the version, and the user may be typing
          // in a cell the attempt snapshot no longer matches.
          const onScreenContents = normalizeContentsForTemplate(form.getValues("contents") ?? {});
          const unchanged =
            currentUpdatedAtRef.current === attempt.version &&
            JSON.stringify(onScreenContents) === JSON.stringify(attempt.contents);
          if (persisted?.ok && persisted.contents && unchanged) {
            form.reset({ contents: persisted.contents });
            if (persisted.updatedAt) {
              currentUpdatedAtRef.current = persisted.updatedAt;
              onUpdatedAtChange?.(persisted.updatedAt);
            }
          }
          return;
        }
        toast.error(result.error ?? "Could not save syllabus. Try again.");
      };
      if (flushSave) {
        const attempt = {
          version: currentUpdatedAtRef.current,
          contents: structuredClone(normalizeContentsForTemplate(form.getValues("contents") ?? {})),
        };
        const result = await flushSave(null, attempt.version || undefined, true);
        if (result === null) {
          // Nothing dirty or no trusted baseline: treat an already-clean save as success.
          toast.success("Saved the syllabus.");
          return;
        }
        if (!result.ok) {
          await reportRefusal(result, attempt);
          return;
        }
        if (result.updatedAt) {
          currentUpdatedAtRef.current = result.updatedAt;
          onUpdatedAtChange?.(result.updatedAt);
        }
        toast.success("Saved the syllabus.");
        return;
      }

      // Fallback when no shared flush is wired (keeps the action usable standalone).
      const contents = normalizeContentsForTemplate(_data.contents);
      const fallbackAttempt = { version: currentUpdatedAtRef.current, contents };
      const result = await updateSyllabus(syllabi.id, contents, {
        standardsRevision: syllabi.standardsRevision ?? undefined,
        expectedUpdatedAt: fallbackAttempt.version || undefined,
      });
      if (!result.ok) {
        await reportRefusal(result, fallbackAttempt);
        return;
      }
      if (result.updatedAt) {
        currentUpdatedAtRef.current = result.updatedAt;
        onUpdatedAtChange?.(result.updatedAt);
      }
      form.reset({ contents: result.contents ?? contents });
      toast.success("Saved the syllabus.");
    },
    [
      form,
      normalizeContentsForTemplate,
      syllabi.id,
      syllabi.standardsRevision,
      readOnly,
      onUpdatedAtChange,
      flushSave,
      drainInflightSaves,
    ],
  );

  // Preview renders the posted contents without writing — like handleDownload,
  // it must stay usable while another user holds a field lock. Only saves gate.
  const handlePreview = useCallback(async () => {
    setIsPreviewing(true);
    setPreviewError(null);
    try {
      const contents = normalizeContentsForTemplate(watchedContents);
      const cacheKey = await createPdfCacheKey(
        [
          "syllabus", syllabi.id, syllabi.template.id, syllabi.standardsRevision ?? "legacy",
          includeAnnotations ? "annotations" : "clean",
        ],
        contents,
      );
      const blob = await fetchPdfBlob(cacheKey, () =>
        fetch(`/pdf/syllabus/${syllabi.id}/preview`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents, annotations: includeAnnotations }),
        }),
      );
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (error) {
      setPreviewUrl(null);
      setPreviewError(error instanceof Error ? error.message : "Could not generate PDF preview. Try again.");
    } finally {
      setIsPreviewing(false);
    }
  }, [includeAnnotations, normalizeContentsForTemplate, syllabi.id, syllabi.template.id, syllabi.standardsRevision, watchedContents]);

  const handleDownload = useCallback(
    async (format: DownloadFormat) => {
      setDownloadingFormat(format);
      try {
        await downloadSyllabus({
          syllabusId: syllabi.id,
          templateId: syllabi.template.id,
          contents: normalizeContentsForTemplate(watchedContents),
          format,
          annotations: includeAnnotations,
          programId: syllabi.programId,
        });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not export syllabus. Try again.");
      } finally {
        setDownloadingFormat(null);
      }
    },
    [includeAnnotations, normalizeContentsForTemplate, syllabi.id, syllabi.programId, syllabi.template.id, watchedContents],
  );

  return {
    previewUrl,
    previewError,
    isPreviewing,
    downloadingFormat,
    includeAnnotations,
    setIncludeAnnotations,
    handleSave,
    handlePreview,
    handleDownload,
  };
}
