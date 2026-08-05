// ─── PDF buffer types ──────────────────────────────────────────────────────────

export type PdfBuffer =
  | {
      data: ArrayLike<number>;
    }
  | ArrayLike<number>;

// ─── Type guard: does the buffer have a `data` envelope? ────────────────────────

export function hasBufferData(
  value: PdfBuffer,
): value is { data: ArrayLike<number> } {
  return typeof value === "object" && value !== null && "data" in value;
}

// ─── Create an object URL from a PDF buffer ────────────────────────────────────

export function createPdfUrl(bufferData: PdfBuffer) {
  const dataArray = hasBufferData(bufferData) ? bufferData.data : bufferData;
  const uint8Array = new Uint8Array(dataArray);
  const blob = new Blob([uint8Array], { type: "application/pdf" });

  return URL.createObjectURL(blob);
}

// ─── Get the scroll container element from a PDF.js iframe ─────────────────────

export function getPdfScrollContainer(frame: HTMLIFrameElement | null) {
  return frame?.contentDocument?.getElementById("viewerContainer");
}

// ─── Print a PDF buffer via a hidden iframe ─────────────────────────────────────

export function printPdfBuffer(bufferData: PdfBuffer) {
  const url = createPdfUrl(bufferData);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.src = url;
  iframe.onload = () => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
  };
  document.body.appendChild(iframe);
  const onAfterPrint = () => {
    document.body.removeChild(iframe);
    URL.revokeObjectURL(url);
    window.removeEventListener("afterprint", onAfterPrint);
  };
  window.addEventListener("afterprint", onAfterPrint);
}
