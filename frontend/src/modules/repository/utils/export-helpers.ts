import { DOCX_MIME } from "@/shared/constants/mime";
import type { DownloadFormat } from "@/shared/types/download";

export function mimeTypeFor(format: DownloadFormat): string {
  return format === "pdf" ? "application/pdf" : DOCX_MIME;
}
