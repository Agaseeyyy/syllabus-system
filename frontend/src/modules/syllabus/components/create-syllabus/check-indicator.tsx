"use client";

import { Check } from "lucide-react";

import { cn } from "@/shared/utils/utils";

export function CheckIndicator({ selected }: { selected: boolean }) {
  return (
    <div
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-full border-2",
        selected
          ? "border-primary bg-primary text-primary-foreground"
          : "border-muted-foreground/40 bg-transparent",
      )}
    >
      {selected ? <Check className="size-3" strokeWidth={3} /> : null}
    </div>
  );
}
