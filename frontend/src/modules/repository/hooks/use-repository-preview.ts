"use client";

import { useCallback, useEffect, useState } from "react";

import {
  createPdfCacheKey,
  fetchPdfBlob,
} from "@/shared/utils/pdf-cache";

/**
 * Fetches the archived syllabus preview (PDF) through the app/pdf proxy
 * route and keeps the raw bytes for rendering, saving, and printing.
 * Archived contents are server-fixed, so the cache key is the syllabus id;
 * repeated views of the same record are instant.
 */
export function useRepositoryPreview(id: string | undefined) {
  const [buffer, setBuffer] = useState<Uint8Array | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const [prevKey, setPrevKey] = useState("");
  const key = `${id ?? ""}:${retryKey}`;
  if (key !== prevKey) {
    setPrevKey(key);
    if (id) {
      setLoading(true);
      setError(undefined);
    }
  }

  useEffect(() => {
    if (!id) return;

    let cancelled = false;

    (async () => {
      const cacheKey = await createPdfCacheKey(["repo", id]);

      try {
        const blob = await fetchPdfBlob(cacheKey, () =>
          fetch(`/pdf/repository/${id}/preview`),
        );
        const pdfBuffer = new Uint8Array(await blob.arrayBuffer());
        if (!cancelled) setBuffer(pdfBuffer);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load the preview",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id, retryKey]);

  const retry = useCallback(() => setRetryKey((key) => key + 1), []);

  return { buffer, error, loading, retry };
}
