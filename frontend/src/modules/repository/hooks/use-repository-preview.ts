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
export function useRepositoryPreview(id: string | undefined, annotations = true) {
  const [retryKey, setRetryKey] = useState(0);
  // Clean and annotated renders are different documents: the flag is part of
  // both the request and the cache key, so the downloaded PDF always matches
  // the export checkbox (an unchecked box can never serve a cached marked PDF).
  const renderMode = annotations ? "annotations" : "clean";

  const { buffer, error, loading } = usePdfPreviewBuffer({
    enabled: !!id,
    resetKey: `${id ?? ""}:${renderMode}:${retryKey}`,
    load: async () => {
      const cacheKey = await createPdfCacheKey(["repo", id, renderMode]);
      const blob = await fetchPdfBlob(cacheKey, () =>
        fetch(`/pdf/repository/${id}/preview?annotations=${annotations}`),
      );
      return new Uint8Array(await blob.arrayBuffer());
    },
  });

  const retry = useCallback(() => setRetryKey((key) => key + 1), []);

  return { buffer, error, loading, retry };
}
