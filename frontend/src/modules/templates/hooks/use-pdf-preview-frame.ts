"use client";

import { useEffect, useMemo, useState } from "react";

import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";
import { createPdfUrl } from "@/shared/utils/pdf-helpers";

/**
 * Owns the PDF preview frame plumbing: derives an object URL from the
 * buffer, revokes it when the buffer changes or unmounts, and polls the
 * viewer's imperative handle for the current zoom scale while `active`.
 */
export function usePdfPreviewFrame({
  buffer,
  viewerRef,
  active = true,
}: {
  buffer: Uint8Array | undefined;
  viewerRef: React.RefObject<PdfViewerHandle | null>;
  active?: boolean;
}) {
  const fileUrl = useMemo(
    () => (buffer ? createPdfUrl(buffer) : undefined),
    [buffer],
  );

  useEffect(() => {
    return () => {
      if (fileUrl) {
        setTimeout(() => URL.revokeObjectURL(fileUrl), 2000);
      }
    };
  }, [fileUrl]);

  const [scale, setScale] = useState(1);

  useEffect(() => {
    if (!active) return;
    const interval = setInterval(() => {
      const viewer = viewerRef.current;
      if (!viewer) return;
      setScale(viewer.getScale());
    }, 300);
    return () => clearInterval(interval);
  }, [active, viewerRef]);

  return { fileUrl, scale };
}
