import type { DownloadFormat } from "@/modules/syllabus/types/download";

export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function mimeTypeFor(format: DownloadFormat): string {
  return format === "pdf" ? "application/pdf" : DOCX_MIME;
}

export function filenameFromHeader(
  contentDisposition: string | null,
  format: DownloadFormat,
): string {
  return (
    contentDisposition
      ?.match(/filename="?([^"]+)"?/)?.[1]
      ?.replace(/[/\\]/g, "-") ?? `syllabus.${format}`
  );
}