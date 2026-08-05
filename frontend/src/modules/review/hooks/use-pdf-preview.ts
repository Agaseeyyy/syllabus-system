"use client";

import { useEffect, useRef, useState } from "react";

import type { SyllabusContents } from "@/shared/types/syllabus";

/**
 * Fetches and caches the generated PDF preview for a syllabus draft.
 *
 * The preview is (re)generated whenever `previewUrl` or `retry` changes.
 * `contents` is read through a ref so the effect deps stay stable: a changed
 * draft does not refetch the preview until the caller bumps `retry`.
 */
export function usePdfPreview(
  previewUrl: string | undefined,
  contents: SyllabusContents,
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

    fetch(previewUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: contentsRef.current }),
    })
      .then(async (res) => {
        if (!res.ok) {
          setError("Unable to generate the document preview. Please try again.");
          return;
        }
        const pdfBuffer = await res.arrayBuffer();
        setBuffer(new Uint8Array(pdfBuffer));
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Network error");
      })
      .finally(() => setLoading(false));
  }, [previewUrl, retryKey]);

  return {
    buffer,
    error,
    loading,
    retry: () => setRetryKey((key) => key + 1),
  };
}
