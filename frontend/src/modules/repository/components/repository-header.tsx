"use client";

import { Repository } from "@/modules/repository/types/repository";
import { DraftHeader } from "@/modules/syllabus/components/draft/draft-header";
import type { DownloadFormat } from "@/modules/syllabus/types/download";
import { triggerDownload } from "@/modules/repository/utils/repository-download";
import { useState } from "react";
import { toast } from "sonner";
export function RepositoryHeaderClient({
  id,
  repository,
}: {
  id: string;
  repository: Repository;
}) {
  const [downloadingFormat, setDownloadingFormat] =
    useState<DownloadFormat | null>(null);
  async function handleDownload(format: DownloadFormat) {
    setDownloadingFormat(format);

    try {
      const res = await fetch(
        `/pdf/repository/${id}/export?format=${format}`,
      );

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(
          body?.error ?? "Failed to download archived syllabus",
        );
      }

      const blob = await res.blob();
      const filename =
        res.headers
          .get("content-disposition")
          ?.match(/filename="?([^"]+)"?/)?.[1] ??
        `syllabus.${format}`;

      triggerDownload(blob, filename);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to download archived syllabus",
      );
    } finally {
      setDownloadingFormat(null);
    }
  }

  return (
    <DraftHeader
      sidebarContent={null}
      course={repository.course}
      academicYear={repository.academicYear}
      semester={repository.semester}
      yearLevel={repository.yearLevel}
      isPreviewing={true}
      onDownload={handleDownload}
      downloadingFormat={downloadingFormat}
    />
  );
}



