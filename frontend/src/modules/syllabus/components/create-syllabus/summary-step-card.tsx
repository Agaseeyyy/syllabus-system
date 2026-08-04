import type { ReactNode } from "react";

import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/utils/utils";
import { Pencil } from "lucide-react";

interface SummaryStepCardProps {
  state: "active" | "completed" | "pending";
  heading: ReactNode;
  children: ReactNode;
  onEdit?: () => void;
}

export function SummaryStepCard({
  state,
  heading,
  children,
  onEdit,
}: SummaryStepCardProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl border p-4 transition-colors",
        state === "active" && "border-primary/60 bg-primary/5",
        state === "completed" && "border-border bg-card/40",
        state === "pending" && "border-border bg-card/20 opacity-50",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">{heading}</div>
        {onEdit ? (
          <Button
            variant="ghost"
            size="icon"
            onClick={onEdit}
            className="size-7 text-muted-foreground hover:text-foreground"
          >
            <Pencil className="size-3.5" />
          </Button>
        ) : null}
      </div>
      {children}
    </div>
  );
}
