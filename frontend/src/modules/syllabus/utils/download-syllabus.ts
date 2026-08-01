import { DOCX_CONTENT_TYPE } from "@/modules/syllabus/lib/constants";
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
};

export async function downloadSyllabus({
  syllabusId,
  templateId,
  contents,
  format,
}: DownloadSyllabusArgs) {
  const response =
    format === "pdf"
      ? await fetch(`/api/v1/syllabus/${syllabusId}/preview-pdf`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents }),
        })
      : await fetch(`/api/v1/templates/${templateId}/export`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ syllabus: contents }),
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
      type: format === "pdf" ? "application/pdf" : DOCX_CONTENT_TYPE,
    }),
    filename,
  );
}
