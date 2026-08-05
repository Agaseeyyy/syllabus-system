"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Fetches the archived syllabus preview (PDF) through the app/pdf proxy
 * route and keeps the raw bytes for rendering, saving, and printing.
 * The buffer is regenerated whenever the id changes or `retry` is called.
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

    fetch(`/pdf/repository/${id}/preview`)
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(
            body?.error ??
              "Unable to generate the document preview. Please try again.",
          );
        }
        return new Uint8Array(await res.arrayBuffer());
      })
      .then((pdfBuffer) => {
        if (!cancelled) setBuffer(pdfBuffer);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load the preview",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, retryKey]);

  const retry = useCallback(() => setRetryKey((key) => key + 1), []);

  return { buffer, error, loading, retry };
}
