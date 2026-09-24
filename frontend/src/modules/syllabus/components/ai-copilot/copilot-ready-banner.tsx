"use client";

import { useState } from "react";
import { X } from "lucide-react";

import { Button } from "@/shared/components/ui/button";

type CopilotReadyBannerProps = {
  pendingSectionCount: number;
  onReviewSuggestions: () => void;
  onAcceptAllPending: () => void;
};

export function CopilotReadyBanner({
  pendingSectionCount,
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
          variant="ghost"
          size="icon"
          className="ml-auto size-6 text-muted-foreground"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss notice"
        >
          <X className="size-3.5" />
        </Button>
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          className="h-7 flex-1 text-xs"
          onClick={onReviewSuggestions}
        >
          Review sections
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 flex-1 text-xs"
          disabled={pendingSectionCount === 0}
          onClick={() => onAcceptAllPending()}
        >
          Accept all ({pendingSectionCount})
        </Button>
      </div>
    </div>
  );
}
