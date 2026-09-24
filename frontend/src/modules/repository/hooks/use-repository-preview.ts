"use client";

import { useCallback, useState } from "react";

import {
  createPdfCacheKey,
  fetchPdfBlob,
} from "@/shared/utils/pdf-cache";
import { usePdfPreviewBuffer } from "@/shared/hooks/use-pdf-preview-buffer";

/**
 * Fetches the archived syllabus preview (PDF) through the app/pdf proxy
 * route and keeps the raw bytes for rendering, saving, and printing.
 * Archived contents are server-fixed, so the cache key is the syllabus id;
 * repeated views of the same record are instant.
 */
export function useRepositoryPreview(id: string | undefined) {
  const [retryKey, setRetryKey] = useState(0);

  const { buffer, error, loading } = usePdfPreviewBuffer({
    enabled: !!id,
    resetKey: `${id ?? ""}:${retryKey}`,
    load: async () => {
      const cacheKey = await createPdfCacheKey(["repo", id!]);
      const blob = await fetchPdfBlob(cacheKey, () =>
        fetch(`/pdf/repository/${id}/preview`),
      );
      return new Uint8Array(await blob.arrayBuffer());
    },
  });

  const retry = useCallback(() => setRetryKey((key) => key + 1), []);

  return { buffer, error, loading, retry };
}
