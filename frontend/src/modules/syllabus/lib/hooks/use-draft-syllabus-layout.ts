"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, useWatch, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";

import { updateSyllabus } from "@/modules/syllabus/actions/syllabus.action";
import { getDraftLandingSectionIndex } from "@/modules/syllabus/lib/helpers/ai-copilot-helpers";
import {
  getEditableSections,
  getSectionProgress,
  normalizeDraftContents,
} from "@/shared/utils/syllabus-utils";
import type {
  SyllabusContents,
  SyllabusDraft,
  SyllabusDraftFormValues,
} from "@/modules/syllabus/types";
import { downloadSyllabus } from "@/modules/syllabus/lib/helpers/download-syllabus";
import type { DownloadFormat } from "@/modules/syllabus/components/draft/download-menu";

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

export function useDraftSyllabusNavigation(
  syllabi: SyllabusDraft,
  watchedContents: SyllabusContents,
) {
  const structure = syllabi.template.structure;
  const sections = useMemo(() => getEditableSections(structure), [structure]);
  const landingIndex = useMemo(() => getDraftLandingSectionIndex(sections), [sections]);
  const [activeIndex, setActiveIndex] = useState(landingIndex);
  useEffect(() => {
    setActiveIndex(landingIndex);
  }, [landingIndex]);
  useEffect(() => {
    setActiveIndex((current) =>
      sections.length === 0 ? 0 : Math.min(current, sections.length - 1),
    );
  }, [sections.length]);
  const activeSection = sections[activeIndex] ?? sections[0];
  const progressBySection = useMemo(
    () =>
      Object.fromEntries(
        sections.map((section) => [section.id, getSectionProgress(section, watchedContents)]),
      ),
    [sections, watchedContents],
  );
  const overallProgress = useMemo(() => {
    const totals = Object.values(progressBySection).reduce(
      (acc, progress) => ({ completed: acc.completed + progress.completed, total: acc.total + progress.total }),
      { completed: 0, total: 0 },
    );
    return totals.total === 0 ? 0 : Math.round((totals.completed / totals.total) * 100);
  }, [progressBySection]);
  const activeProgress = activeSection ? progressBySection[activeSection.id] : undefined;
  const navigateToSection = useCallback(
    (sectionId: string) => {
      const nextIndex = sections.findIndex((section) => section.id === sectionId);
      if (nextIndex !== -1) setActiveIndex(nextIndex);
    },
    [sections],
  );
  const goToPreviousSection = useCallback(() => setActiveIndex((c) => Math.max(0, c - 1)), []);
  const goToNextSection = useCallback(
    () => setActiveIndex((c) => Math.min(sections.length - 1, c + 1)),
    [sections.length],
  );
  return {
    sections,
    activeIndex,
    setActiveIndex,
    activeSection,
    activeProgress,
    progressBySection,
    overallProgress,
    navigateToSection,
    goToPreviousSection,
    goToNextSection,
  };
}

export function useDraftSyllabusDraftActions({
  syllabi,
  form,
  watchedContents,
  normalizeContentsForTemplate,
}: {
  syllabi: SyllabusDraft;
  form: UseFormReturn<SyllabusDraftFormValues>;
  watchedContents: SyllabusContents;
  normalizeContentsForTemplate: (contents: SyllabusContents) => SyllabusContents;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<DownloadFormat | null>(null);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const handleSave = useCallback(
    async (data: SyllabusDraftFormValues) => {
      const contents = normalizeContentsForTemplate(data.contents);
      const result = await updateSyllabus(syllabi.id, contents);
      if (!result.ok) {
        toast.error(result.error ?? "Unable to save syllabus");
        return;
      }
      form.reset({ contents });
      toast.success("Syllabus saved successfully");
    },
    [form, normalizeContentsForTemplate, syllabi.id],
  );

  const handlePreview = useCallback(async () => {
    setPreviewOpen(true);
    setIsPreviewing(true);
    setPreviewError(null);
    try {
      const response = await fetch(`/api/v1/syllabus/${syllabi.id}/preview-pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: normalizeContentsForTemplate(watchedContents) }),
      });
      if (!response.ok) throw new Error("Unable to generate PDF preview");
      setPreviewUrl(URL.createObjectURL(await response.blob()));
    } catch (error) {
      setPreviewUrl(null);
      setPreviewError(error instanceof Error ? error.message : "Unable to generate PDF preview");
    } finally {
      setIsPreviewing(false);
    }
  }, [normalizeContentsForTemplate, syllabi.id, watchedContents]);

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
