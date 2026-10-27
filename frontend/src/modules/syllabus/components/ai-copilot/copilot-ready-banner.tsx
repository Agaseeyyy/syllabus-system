"use client";

import { useState } from "react";
import { X } from "lucide-react";

import { Button } from "@/shared/components/ui/button";

type CopilotReadyBannerProps = {
  pendingSectionCount: number;
  // Parts of the request the server could not deliver. They belong beside the
  // suggestions, not in a toast that disappears before it is read.
  shortfalls?: string[];
  onReviewSuggestions: () => void;
  onAcceptAllPending: () => void;
};

export function CopilotReadyBanner({
  pendingSectionCount,
  shortfalls,
  onReviewSuggestions,
  onAcceptAllPending,
}: CopilotReadyBannerProps) {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-primary/35 bg-primary/10 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium text-foreground">
          {pendingSectionCount} section suggestion
          {pendingSectionCount === 1 ? "" : "s"} ready
        </span>
        <Button
          type="button"
          variant="quiet"
          size="icon"
          className="ml-auto size-6"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss notice"
        >
          <X className="size-3.5" />
        </Button>
      </div>
      {shortfalls && shortfalls.length > 0 ? (
        <p className="text-xs text-muted-foreground" role="status">
          {shortfalls.join(" ")}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="button" size="sm" className="flex-1" onClick={onReviewSuggestions}>
          Review sections
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="flex-1"
          disabled={pendingSectionCount === 0}
          onClick={() => onAcceptAllPending()}
        >
          Accept all ({pendingSectionCount})
        </Button>
      </div>
    </div>
  );
}
