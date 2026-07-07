import type { SyllabusContents } from "@/modules/syllabus/types";
import type { DownloadFormat } from "@/modules/syllabus/components/draft/download-menu";

type DownloadSyllabusArgs = {
  syllabusId: string;
  templateId: string;
  contents: SyllabusContents;
  format: DownloadFormat;
};

const DOCX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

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
  const filename =
    getFilename(response.headers.get("content-disposition")) ??
    `syllabus.${format}`;

  triggerDownload(
    new Blob([blob], {
      type: format === "pdf" ? "application/pdf" : DOCX_CONTENT_TYPE,
    }),
    filename,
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
