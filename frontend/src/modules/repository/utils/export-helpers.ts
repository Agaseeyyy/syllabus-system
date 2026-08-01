import type { DownloadFormat } from "@/shared/types/download";

export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function mimeTypeFor(format: DownloadFormat): string {
  return format === "pdf" ? "application/pdf" : DOCX_MIME;
}
