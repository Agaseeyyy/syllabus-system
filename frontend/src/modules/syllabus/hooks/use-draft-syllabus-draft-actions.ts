"use client";

import { useCallback, useEffect, useState } from "react";
import { type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";

import { updateSyllabus } from "@/modules/syllabus/actions/update-syllabus.action";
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
}: {
  syllabi: SyllabusDraft;
  form: UseFormReturn<SyllabusDraftFormValues>;
  watchedContents: SyllabusContents;
  normalizeContentsForTemplate: (contents: SyllabusContents) => SyllabusContents;
  readOnly?: boolean;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<DownloadFormat | null>(null);

  useEffect(() => () => {
    if (previewUrl) setTimeout(() => URL.revokeObjectURL(previewUrl), 2000);
  }, [previewUrl]);

  const handleSave = useCallback(
    async (data: SyllabusDraftFormValues) => {
      if (readOnly) return;
      const contents = normalizeContentsForTemplate(data.contents);
      const result = await updateSyllabus(syllabi.id, contents);
      if (!result.ok) {
        toast.error(result.error ?? "Could not save syllabus. Try again.");
        return;
      }
      form.reset({ contents });
      toast.success("Saved the syllabus.");
    },
    [form, normalizeContentsForTemplate, syllabi.id, readOnly],
  );

  // Preview renders the posted contents without writing — like handleDownload,
  // it must stay usable while another user holds a field lock. Only saves gate.
  const handlePreview = useCallback(async () => {
    setIsPreviewing(true);
    setPreviewError(null);
    try {
      const contents = normalizeContentsForTemplate(watchedContents);
      const cacheKey = await createPdfCacheKey(
        ["syllabus", syllabi.id, syllabi.template.id, syllabi.standardsRevision ?? "legacy"],
        contents,
      );
      const blob = await fetchPdfBlob(cacheKey, () =>
        fetch(`/pdf/syllabus/${syllabi.id}/preview`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents }),
        }),
      );
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (error) {
      setPreviewUrl(null);
      setPreviewError(error instanceof Error ? error.message : "Could not generate PDF preview. Try again.");
    } finally {
      setIsPreviewing(false);
    }
  }, [normalizeContentsForTemplate, syllabi.id, syllabi.template.id, syllabi.standardsRevision, watchedContents]);

  const handleDownload = useCallback(
    async (format: DownloadFormat) => {
      setDownloadingFormat(format);
      try {
        await downloadSyllabus({
          syllabusId: syllabi.id,
          templateId: syllabi.template.id,
          contents: normalizeContentsForTemplate(watchedContents),
          format,
        });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not export syllabus. Try again.");
      } finally {
        setDownloadingFormat(null);
      }
    },
    [normalizeContentsForTemplate, syllabi.id, syllabi.template.id, watchedContents],
  );

  return {
    previewUrl,
    previewError,
    isPreviewing,
    downloadingFormat,
    handleSave,
    handlePreview,
    handleDownload,
  };
}
