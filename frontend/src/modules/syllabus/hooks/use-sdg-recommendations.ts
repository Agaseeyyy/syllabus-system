"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type SdgSuggestionResult = { ok: true; suggestions: { id: string; reason: string }[] } | { ok: false; error: string };

export function useSdgRecommendations({ evidenceKey, hasEvidence, selectedCount, disabled, request }: {
  evidenceKey: string;
  hasEvidence: boolean;
  selectedCount: number;
  disabled: boolean;
  request: () => Promise<SdgSuggestionResult>;
}) {
  const [result, setResult] = useState<{ key: string; suggestions: { id: string; reason: string }[]; error?: string }>();
  const [pendingKey, setPendingKey] = useState<string>();
  const attempted = useRef(false);
  const generation = useRef(0);
  const currentKey = useRef(evidenceKey);
  const requestRef = useRef(request);
  const mounted = useRef(false);
  useEffect(() => { currentKey.current = evidenceKey; requestRef.current = request; });
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const suggest = useCallback(async () => {
    if (!hasEvidence || disabled) return;
    const version = ++generation.current;
    const key = evidenceKey;
    setPendingKey(key);
    setResult(undefined);
    try {
      const response = await requestRef.current();
      if (!mounted.current || version !== generation.current || currentKey.current !== key) return;
      setResult(response.ok ? { key, suggestions: response.suggestions } : { key, suggestions: [], error: response.error });
    } catch {
      if (mounted.current && version === generation.current && currentKey.current === key) setResult({ key, suggestions: [], error: "Could not reach SAM. Retry or select SDGs manually." });
    } finally {
      if (mounted.current && version === generation.current) setPendingKey(undefined);
    }
  }, [evidenceKey, hasEvidence, disabled]);
  useEffect(() => {
    if (attempted.current || !hasEvidence || selectedCount || disabled) return;
    attempted.current = true;
    void suggest();
  }, [hasEvidence, selectedCount, disabled, suggest]);
  return {
    suggestions: result?.key === evidenceKey ? result.suggestions : [],
    error: result?.key === evidenceKey ? result.error : undefined,
    attempted: result?.key === evidenceKey,
    outdated: Boolean(result && result.key !== evidenceKey),
    pending: pendingKey === evidenceKey,
    suggest,
  };
}
