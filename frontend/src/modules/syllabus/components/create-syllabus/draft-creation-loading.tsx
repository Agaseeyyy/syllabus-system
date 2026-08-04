"use client";

import { useEffect, useState } from "react";

import { Spinner } from "@/shared/components/ui/spinner";
import { MESSAGES } from "@/modules/syllabus/lib/constants";

export function DraftCreationLoadingOverlay({ open }: { open: boolean }) {
  const [msgIndex, setMsgIndex] = useState(0);

  const [prevOpen, setPrevOpen] = useState(open);
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) setMsgIndex(0);
  }

  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => {
      setMsgIndex((i) => (i + 1) % MESSAGES.length);
    }, 1400);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-background/85 backdrop-blur-sm"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <Spinner className="size-10 text-primary" />
      <p className="max-w-xs text-center text-sm font-medium text-foreground">
        {MESSAGES[msgIndex]}
      </p>
      <p className="text-xs text-muted-foreground">Please wait…</p>
    </div>
  );
}
