"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Wand2 } from "lucide-react";

import { Button } from "@/shared/components/ui/button";

type LayoutReport = {
  needsAutoFix: boolean;
  violations: {
    floatingTables: unknown[];
    autoWidthTables: unknown[];
    oversizedTables: unknown[];
    sidebarOverlaps: { table: number; preview: string }[];
  };
} | null;

/**
 * Shows a banner when tables will misrender in OnlyOffice. Lets the user trigger the auto-fix.
 */
export function LayoutFixBanner({ templateId }: { templateId: string }) {
  const router = useRouter();
  const [report, setReport] = useState<LayoutReport>(null);
  const [isFixing, setIsFixing] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!templateId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/v1/templates/${templateId}/layout-report`);
        if (!res.ok) return;
        const body = await res.json();
        if (!cancelled) setReport(body.report);
      } catch {
        // Advisory only: the workspace works without the report.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [templateId]);

  if (!report?.needsAutoFix) return null;

  const fix = async () => {
    setIsFixing(true);
    setError(undefined);
    try {
      const res = await fetch(`/api/v1/templates/${templateId}/fix-layout`, {
        method: "POST",
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.error ?? "Cannot fix the layout. Try again.");
      }
      setReport(body.report);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cannot fix the layout. Try again.");
    } finally {
      setIsFixing(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
      <AlertTriangle className="size-4 shrink-0 text-amber-500" />
      <p className="min-w-0 flex-1 text-amber-600 dark:text-amber-400">
        Some tables will not render correctly in the preview. Use Auto-fix to realign them.
      </p>
      <Button type="button" size="sm" variant="outline" onClick={fix} disabled={isFixing}>
        {isFixing ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />}
        Auto-fix layout
      </Button>
      {error ? <span className="text-destructive">{error}</span> : null}
    </div>
  );
}