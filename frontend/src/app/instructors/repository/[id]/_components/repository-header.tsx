"use client";

import { Repository } from "@/app/instructors/(main)/repository/types";
import { DraftHeader } from "@/app/instructors/syllabi-list/[id]/_components/draft-header";
import { DownloadFormat } from "@/app/instructors/syllabi-list/[id]/_components/draft-header/download-menu";
import { API_BASE_URL } from "@/lib/contants";
import { useState } from "react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";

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
      const response = await fetch(
        API_BASE_URL + `/v1/repository/${id}/export?format=${format}`,
        {
          credentials: "include",
        },
      );

      if (!response.ok) {
        throw new Error("Failed to download archived syllabus");
      }

      const blob = await response.blob();
      const filename =
        getFilename(response.headers.get("content-disposition")) ??
        `syllabus.${format}`;

      triggerDownload(
        new Blob([blob], {
          type:
            format === "pdf"
              ? "application/pdf"
              : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }),
        filename,
      );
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

function getFilename(contentDisposition: string | null) {
  return contentDisposition
    ?.match(/filename="?([^"]+)"?/)?.[1]
    ?.replace(/[/\\]/g, "-");
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
