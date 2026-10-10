"use client";

import { useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { ImportUnmappedSheet, type UnmappedItem } from "./import-unmapped-sheet";

export function ImportUnmappedNotice({
  items,
  warnings = [],
  filename,
}: {
  items: UnmappedItem[];
  warnings?: string[];
  filename?: string;
}) {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const noticeText = [
    items.length > 0
      ? `The system did not map ${items.length} sections from ${filename || "the imported file"} to this template.`
      : "",
    ...warnings,
  ].filter(Boolean).join(" ");

  if ((items.length === 0 && warnings.length === 0) || dismissed) return null;

  return (
    <>
      <div className="flex items-center justify-between border-b bg-warning/10 px-4 py-1.5 text-xs text-warning shrink-0">
        <div className="flex items-center gap-2 truncate">
          <span className="font-semibold">Import Notes:</span>
          <span className="truncate">{noticeText}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {items.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="chip"
              onClick={() => setOpen(true)}
              className="cursor-pointer"
            >
              View Notes ({items.length})
            </Button>
          )}
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="text-muted-foreground hover:text-foreground text-xs px-1 cursor-pointer"
            aria-label="Dismiss import notice"
          >
            ✕
          </button>
        </div>
      </div>

      {items.length > 0 && (
        <ImportUnmappedSheet open={open} onOpenChange={setOpen} items={items} filename={filename} />
      )}
    </>
  );
}
