// ─── PDF buffer types ──────────────────────────────────────────────────────────

type PdfBuffer =
  | {
      data: ArrayLike<number>;
    }
  | ArrayLike<number>;

// ─── Type guard: does the buffer have a `data` envelope? ────────────────────────

function hasBufferData(value: PdfBuffer): value is { data: ArrayLike<number> } {
  return typeof value === "object" && value !== null && "data" in value;
}

// ─── Create an object URL from a PDF buffer ────────────────────────────────────

function createPdfUrl(bufferData: PdfBuffer) {
  const dataArray = hasBufferData(bufferData) ? bufferData.data : bufferData;
  const uint8Array = new Uint8Array(dataArray);
  const blob = new Blob([uint8Array], { type: "application/pdf" });

  return URL.createObjectURL(blob);
}

// ─── Get the scroll container element from a PDF.js iframe ─────────────────────

function getPdfScrollContainer(frame: HTMLIFrameElement | null) {
  return frame?.contentDocument?.getElementById("viewerContainer");
}

export { hasBufferData, createPdfUrl, getPdfScrollContainer };
export type { PdfBuffer };