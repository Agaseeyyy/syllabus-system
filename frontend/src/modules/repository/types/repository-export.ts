import type { DownloadFormat } from "@/modules/syllabus/types/download";

export type RepositoryExportBlob = {
  bytes: ArrayBuffer;
  filename: string;
  mimeType: string;
};

export type GetRepositoryExportResult =
  | { ok: true; data: RepositoryExportBlob }
  | { ok: false; error: string };

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function mimeTypeFor(format: DownloadFormat): string {
  return format === "pdf" ? "application/pdf" : DOCX_MIME;
}

function filenameFromHeader(
  contentDisposition: string | null,
  format: DownloadFormat,
): string {
  return (
    contentDisposition
      ?.match(/filename="?([^"]+)"?/)?.[1]
      ?.replace(/[/\\]/g, "-") ?? `syllabus.${format}`
  );
}