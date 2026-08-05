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
  const [previewOpen, setPreviewOpen] = useState(false);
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
        toast.error(result.error ?? "Unable to save syllabus");
        return;
      }
      form.reset({ contents });
      toast.success("Syllabus saved successfully");
    },
    [form, normalizeContentsForTemplate, syllabi.id, readOnly],
  );

  const handlePreview = useCallback(async () => {
    if (readOnly) return;
    setPreviewOpen(true);
    setIsPreviewing(true);
    setPreviewError(null);
    try {
      const contents = normalizeContentsForTemplate(watchedContents);
      const cacheKey = await createPdfCacheKey(
        ["syllabus", syllabi.id, syllabi.template.id],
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
      setPreviewError(error instanceof Error ? error.message : "Unable to generate PDF preview");
    } finally {
      setIsPreviewing(false);
    }
  }, [normalizeContentsForTemplate, syllabi.id, syllabi.template.id, watchedContents, readOnly]);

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
        toast.error(error instanceof Error ? error.message : "Unable to download syllabus");
      } finally {
        setDownloadingFormat(null);
      }
    },
    [normalizeContentsForTemplate, syllabi.id, syllabi.template.id, watchedContents],
  );

  return {
    previewOpen,
    setPreviewOpen,
    previewUrl,
    previewError,
    isPreviewing,
    downloadingFormat,
    handleSave,
    handlePreview,
    handleDownload,
  };
}
