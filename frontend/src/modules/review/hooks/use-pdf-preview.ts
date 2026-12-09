"use client";

import { useEffect, useRef, useState } from "react";

import type { SyllabusContents } from "@/shared/types/syllabus";
import {
  createPdfCacheKey,
  fetchPdfBlob,
} from "@/shared/utils/pdf-cache";

/**
 * Fetches and caches the generated PDF preview for a syllabus draft.
 *
 * The preview is (re)generated whenever `previewUrl`, `syllabusId`, or
 * `templateId` changes. `contents` is read through a ref so the effect deps
 * stay stable: a changed draft does not refetch the preview until the caller
 * bumps `retry`. Hits go through the client-side IndexedDB cache, so
 * repeated previews of unchanged contents are instant and offline.
 */
export function usePdfPreview(
  previewUrl: string | undefined,
  contents: SyllabusContents,
  syllabusId?: string,
  templateId?: string,
  annotations = true,
) {
  const [buffer, setBuffer] = useState<Uint8Array | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const contentsRef = useRef(contents);

  // Keep the ref in sync without refetching on every contents change; the
  // fetch effect reads it when a (re)generation actually runs.
  useEffect(() => {
    contentsRef.current = contents;
  }, [contents]);

  const [prevKey, setPrevKey] = useState("");
  const key = `${previewUrl ?? ""}:${retryKey}`;
  if (key !== prevKey) {
    setPrevKey(key);
    if (previewUrl) {
      setLoading(true);
      setError(undefined);
    }
  }

  useEffect(() => {
    if (!previewUrl) return;

    let cancelled = false;

    (async () => {
      // Clean and annotated renders are different documents: the flag is part
      // of the request and the cache key so a download can never serve the
      // other mode's PDF.
      const renderMode = annotations ? "annotations" : "clean";
      const cacheKey = await createPdfCacheKey(
        ["syllabus", syllabusId, templateId, renderMode],
        contentsRef.current,
      );

      try {
        // Channel 2 (client REST) by design: binary transfer. The POST returns a
        // PDF blob cached in IndexedDB via fetchPdfBlob; a Server Action cannot
        // round-trip a binary response, and generation must stay abortable.
        const blob = await fetchPdfBlob(cacheKey, () =>
          fetch(previewUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contents: contentsRef.current, annotations }),
          }),
        );
        const pdfBuffer = new Uint8Array(await blob.arrayBuffer());
        if (!cancelled) setBuffer(pdfBuffer);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Network error");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [annotations, previewUrl, retryKey, syllabusId, templateId]);

  return {
    buffer,
    error,
    loading,
    retry: () => setRetryKey((key) => key + 1),
  };
}
