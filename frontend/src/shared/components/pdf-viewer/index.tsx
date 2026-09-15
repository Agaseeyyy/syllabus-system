"use client";

import dynamic from "next/dynamic";
import { forwardRef } from "react";
import { Spinner } from "@/shared/components/ui/spinner";
import type { PdfViewerHandle, PdfViewerProps } from "./pdf-viewer";

/**
 * PdfViewer must be loaded client-side only — react-pdf references DOMMatrix
 * at module evaluation, which crashes server rendering.
 */
const PdfViewerInner = dynamic(
  () => import("./pdf-viewer").then((m) => m.PdfViewer),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center">
        <Spinner data-icon="inline-start" />
      </div>
    ),
  },
);

export const PdfViewer = forwardRef<PdfViewerHandle, PdfViewerProps>(
  function PdfViewer(props, ref) {
    return <PdfViewerInner {...props} ref={ref} />;
  },
);

export type { PdfViewerHandle, PdfViewerProps } from "./pdf-viewer";
