import { toast } from "sonner";

import { API_ORIGIN } from "@/shared/constants/api";
import { DOCX_MIME } from "@/shared/constants/mime";
import type { DownloadFormat } from "@/shared/types/download";
import {
  filenameFromHeader,
  triggerDownload,
} from "@/shared/utils/download-document";
import type { SyllabusContents } from "@/modules/syllabus/types/syllabus";

type DownloadSyllabusArgs = {
  syllabusId: string;
  templateId: string;
  contents: SyllabusContents;
  format: DownloadFormat;
  /** Staff default on; public share never reaches this helper. */
  annotations?: boolean;
  /** Program whose configured highlight colours the DOCX export uses. */
  programId?: string;
};

/**
 * Channel 2 (client REST) by design: binary transfer. The POST returns a PDF/DOCX
 * blob consumed via URL.createObjectURL; a Server Action cannot round-trip a
 * binary response to the browser.
 */
export async function downloadSyllabus({
  syllabusId,
  templateId,
  contents,
  format,
  annotations,
  programId,
}: DownloadSyllabusArgs) {
  const response =
    format === "pdf"
      ? await fetch(`${API_ORIGIN}/api/v1/syllabus/${syllabusId}/preview-pdf`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ contents, annotations }),
        })
      : await fetch(`${API_ORIGIN}/api/v1/templates/${templateId}/export`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ syllabus: contents, annotations, programId }),
        });

  if (!response.ok) {
    throw new Error(`Unable to download ${format.toUpperCase()}`);
  }

  const blob = await response.blob();
  const filename = filenameFromHeader(
    response.headers.get("content-disposition"),
    `syllabus.${format}`,
  );

  triggerDownload(
    new Blob([blob], {
      type: format === "pdf" ? "application/pdf" : DOCX_MIME,
    }),
    filename,
  );
  // A binary download gives no on-page feedback, so confirm it explicitly.
  toast.success(`${filename} downloaded.`);
}
