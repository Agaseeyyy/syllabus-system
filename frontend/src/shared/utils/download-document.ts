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

/** Fetches a DOCX export endpoint and returns the blob plus parsed filename. */
export async function fetchDocxExport(
  url: string,
  init: RequestInit,
  fallbackFilename: string,
): Promise<DocxDownloadResult> {
  const res = await fetch(url, init);

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? "Failed to download DOCX");
  }

  return {
    blob: await res.blob(),
    filename: filenameFromHeader(
      res.headers.get("content-disposition"),
      fallbackFilename,
    ),
  };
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
    return;
  }

  if (!fetchDocx) throw new Error("DOCX export is not available");
  const { blob, filename } = await fetchDocx();
  triggerDownload(blob, filename);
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
