"use client";

import { Repository } from "@/modules/repository/types/repository";
import { DraftHeader } from "@/modules/syllabus/components/draft/draft-header";
import type { DownloadFormat } from "@/modules/syllabus/types/download";
import { downloadRepositoryExport } from "@/modules/repository/actions/download-repository-export.action";
import { base64ToBytes, triggerDownload } from "@/modules/repository/lib/helpers/repository-download";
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
      const result = await downloadRepositoryExport(id, format);

      if (!result.ok) {
        throw new Error(result.error);
      }

      const { base64, filename, mimeType } = result.data;
      const bytes = base64ToBytes(base64);
      triggerDownload(new Blob([bytes as BlobPart], { type: mimeType }), filename);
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



