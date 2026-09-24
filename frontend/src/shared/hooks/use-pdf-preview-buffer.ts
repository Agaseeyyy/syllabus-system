"use client";

import { useEffect, useState } from "react";

import { useAsRef } from "@/shared/hooks/use-as-ref";

/**
 * Owns the loading lifecycle of a PDF preview buffer: refetches whenever
 * `resetKey` changes (or loading is (re-)enabled) and drops results from
 * requests that were superseded before they resolved.
 */
export function usePdfPreviewBuffer({
  enabled,
  resetKey,
  load,
}: {
  enabled: boolean;
  resetKey: string;
  load: () => Promise<Uint8Array>;
}) {
  const [buffer, setBuffer] = useState<Uint8Array | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const loadRef = useAsRef(load);

  const [prevKey, setPrevKey] = useState("");
  const key = enabled ? resetKey : "";
  if (key !== prevKey) {
    setPrevKey(key);
    if (enabled) {
      setLoading(true);
      setError(undefined);
    }
  }

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;

    loadRef
      .current()
      .then((pdfBuffer) => {
        if (!cancelled) setBuffer(pdfBuffer);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load the preview"
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, resetKey, loadRef]);

  return { buffer, error, loading };
}
