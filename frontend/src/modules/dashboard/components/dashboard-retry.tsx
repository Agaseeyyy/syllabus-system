"use client";

import { useRouter } from "next/navigation";
import { RotateCw } from "lucide-react";
import { Button } from "@/shared/components/ui/button";

export function DashboardRetry() {
  const router = useRouter();

  return (
    <Button
      variant="outline"
      size="sm"
      className="mt-3"
      onClick={() => router.refresh()}
    >
      <RotateCw data-icon="inline-start" className="size-3.5" />
      Try again
    </Button>
  );
}
