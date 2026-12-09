import { toast } from "sonner";

import type { DownloadFormat } from "@/shared/types/download";
import {
  hasBufferData,
  type PdfBuffer,
} from "@/shared/utils/pdf-helpers";

export type DocxDownloadResult = { blob: Blob; filename: string };

export type DownloadDocumentOptions = {
  format: DownloadFormat;
  pdfBuffer?: PdfBuffer;
  pdfFilename?: string;
  fetchDocx?: () => Promise<DocxDownloadResult>;
};

/** Parses a filename from a Content-Disposition header. */
export function filenameFromHeader(
  contentDisposition: string | null,
  fallback: string,
): string {
  return (
    contentDisposition
      ?.match(/filename="?([^"]+)"?/)?.[1]
      ?.replace(/[/\\]/g, "-") ?? fallback
  );
}

/**
 * Downloads a document in the requested format.
 * PDF is generated from an already-loaded buffer (no network round trip);
 * DOCX is fetched through the caller-provided export fetcher.
 */
export async function downloadDocument({
  format,
  pdfBuffer,
  pdfFilename = "syllabus.pdf",
  fetchDocx,
}: DownloadDocumentOptions) {
  if (format === "pdf") {
    if (!pdfBuffer) throw new Error("PDF preview is not ready");
    const data = hasBufferData(pdfBuffer) ? pdfBuffer.data : pdfBuffer;
    triggerDownload(
      new Blob([new Uint8Array(data)], { type: "application/pdf" }),
      pdfFilename,
    );
    toast.success(`${pdfFilename} downloaded.`);
    return;
  }

  if (!fetchDocx) throw new Error("DOCX export is not available");
  const { blob, filename } = await fetchDocx();
  triggerDownload(blob, filename);
  // A binary download gives no on-page feedback, so confirm it on every surface.
  toast.success(`${filename} downloaded.`);
}

/** Triggers a browser file download from a Blob. */
export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
