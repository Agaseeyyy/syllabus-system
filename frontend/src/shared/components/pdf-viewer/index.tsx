"use client";

import dynamic from "next/dynamic";
import { Spinner } from "@/shared/components/ui/spinner";

/**
 * PdfViewer must be loaded client-side only — react-pdf references DOMMatrix
 * at module evaluation, which crashes server rendering.
 */
export const PdfViewer = dynamic(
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

export type { PdfViewerHandle } from "./pdf-viewer";
