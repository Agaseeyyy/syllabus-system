import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

// ─── StepNode ─────────────────────────────────────────────────────────────────

function StepNode({
  label,
  index,
  done = false,
  active = false,
}: {
  label: string;
  index: number;
  done?: boolean;
  active?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className={cn(
          "size-11 rounded-full grid place-items-center text-sm font-bold border-2 transition-colors",
          done || active
            ? "bg-primary border-primary text-primary-foreground shadow-md"
            : "bg-muted border-border text-muted-foreground",
        )}
      >
        {done ? <Check className="size-5" strokeWidth={2.5} /> : index}
      </div>
      <span
        className={cn(
          "text-xs font-medium whitespace-nowrap",
          active || done ? "text-primary" : "text-muted-foreground",
        )}
      >
        {label}
      </span>
    </div>
  );
}

// ─── Stepper ─────────────────────────────────────────────────────────────────

export function Stepper({ step }: { step: number }) {
  return (
    <div className="flex items-start justify-center gap-0 mb-6">
      <StepNode
        label="Academic Context"
        index={1}
        done={step > 1}
        active={step === 1}
      />
      <div
        className={cn(
          "h-0.5 w-24 mt-5 transition-colors",
          step > 1 ? "bg-primary" : "bg-border",
        )}
      />
      <StepNode
        label="Course Selection"
        index={2}
        done={step > 2}
        active={step === 2}
      />
      <div
        className={cn(
          "h-0.5 w-24 mt-5 transition-colors",
          step > 2 ? "bg-primary" : "bg-border",
        )}
      />
      <StepNode label="Settings & AI" index={3} active={step === 3} />
    </div>
  );
}
