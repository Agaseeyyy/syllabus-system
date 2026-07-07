"use client";

import { Repository } from "@/modules/repository/types";
import { DraftHeader } from "@/modules/syllabus/components/draft/draft-header";
import type { DownloadFormat } from "@/modules/syllabus/components/draft/download-menu";
import { downloadRepositoryExport } from "@/modules/repository/actions/download-repository-export.action";
import { useState } from "react";
import { toast } from "sonner";
import { Skeleton } from "@/shared/components/ui/skeleton";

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

export function RepositoryHeaderSkeleton() {
  return (
    <div className="flex items-center justify-between border-b border-border bg-background px-4 py-3">
      <div className="flex min-w-0 items-center gap-2">
        <Skeleton className="size-7" />
        <Skeleton className="size-7" />
        <Skeleton className="h-5 w-16 rounded-full" />
        <div className="flex min-w-0 items-center gap-2">
          <Skeleton className="h-5 w-56 max-md:w-32" />
          <Skeleton className="h-4 w-16" />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Skeleton className="hidden h-5 w-48 rounded-full xl:block" />
        <Skeleton className="hidden h-5 w-40 rounded-full lg:block" />
        <Skeleton className="h-8 w-24" />
      </div>
    </div>
  );
}

function base64ToBytes(base64: string): Uint8Array {
  const binary =
    typeof atob === "function"
      ? atob(base64)
      : Buffer.from(base64, "base64").toString("binary");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
