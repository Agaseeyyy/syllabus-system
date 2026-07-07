"use client";

import { useEffect } from "react";
import { Button } from "@/shared/components/ui/button";

export default function ReviewQueueItemError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-100 flex-col items-center justify-center gap-4 p-6 text-center">
      <h2 className="text-xl font-semibold text-foreground">
        Something went wrong loading this review item.
      </h2>
      <p className="text-sm text-muted-foreground max-w-md">
        {error.message ||
          "An unexpected error occurred while loading the review queue item."}
      </p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
