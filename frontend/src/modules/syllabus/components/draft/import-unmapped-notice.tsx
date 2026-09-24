"use client";

import { useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { ImportUnmappedSheet, type UnmappedItem } from "./import-unmapped-sheet";

export function ImportUnmappedNotice({
  items,
  filename,
}: {
  items: UnmappedItem[];
  filename?: string;
}) {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  if (items.length === 0 || dismissed) return null;

  return (
    <>
      <div className="flex items-center justify-between border-b bg-amber-500/10 px-4 py-1.5 text-xs text-amber-950 dark:text-amber-200 shrink-0">
        <div className="flex items-center gap-2 truncate">
          <span className="font-semibold">Import Notes:</span>
          <span className="truncate">
            The system did not map {items.length} sections from{" "}
            {filename || "the imported file"} to this template.
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen(true)}
            className="h-6 px-2 text-xs bg-background/80 hover:bg-background cursor-pointer"
          >
            View Notes ({items.length})
          </Button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="text-muted-foreground hover:text-foreground text-xs px-1 cursor-pointer"
            aria-label="Dismiss banner"
          >
            ✕
          </button>
        </div>
      </div>

      <ImportUnmappedSheet
        open={open}
        onOpenChange={setOpen}
        items={items}
        filename={filename}
      />
    </>
  );
}
