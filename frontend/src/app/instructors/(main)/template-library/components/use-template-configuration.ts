"use client";

import { useEffect, useState } from "react";

export function useTemplateConfiguration<T>({
  open,
  templateId,
  load,
}: {
  open: boolean;
  templateId?: string;
  load: (templateId: string) => Promise<T | null>;
}) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !templateId) return;

    let cancelled = false;

    async function run() {
      setLoading(true);
      try {
        const next = await load(templateId ?? "");
        if (!cancelled) {
          setData(next);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    run();

    return () => {
      cancelled = true;
    };
  }, [open, templateId, load]);

  return {
    data,
    loading,
    setData,
  };
}
