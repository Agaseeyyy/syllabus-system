"use client";

import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CircleAlertIcon,
  DatabaseIcon,
  LibraryIcon,
  Loader2Icon,
  ShieldAlertIcon,
  WrenchIcon,
} from "lucide-react";

import type { GenerationEvent } from "@/modules/syllabus/types/ai";
import { cn } from "@/shared/utils/utils";

// Per-type presentation for the generation event timeline. Guard rejections
// are the loud ones — they tell the user WHY nothing was generated.
const EVENT_PRESENTATION: Record<
  GenerationEvent["type"],
  { icon: typeof CheckCircle2Icon; tone: string; label: string }
> = {
  guard_rejected: {
    icon: ShieldAlertIcon,
    tone: "text-amber-600 dark:text-amber-400",
    label: "Instruction rejected",
  },
  chunk_done: {
    icon: CheckCircle2Icon,
    tone: "text-muted-foreground",
    label: "Section generated",
  },
  grounding_gap: {
    icon: CircleAlertIcon,
    tone: "text-amber-600 dark:text-amber-400",
    label: "Library check",
  },
  repaired: {
    icon: WrenchIcon,
    tone: "text-blue-600 dark:text-blue-400",
    label: "References restored",
  },
  aligned: {
    icon: LibraryIcon,
    tone: "text-muted-foreground",
    label: "Weekly reading matched",
  },
  deduped: {
    icon: DatabaseIcon,
    tone: "text-muted-foreground",
    label: "Cleaned",
  },
  degraded: {
    icon: AlertTriangleIcon,
    tone: "text-amber-600 dark:text-amber-400",
    label: "Provider slowed",
  },
  done: {
    icon: CheckCircle2Icon,
    tone: "text-emerald-600 dark:text-emerald-400",
    label: "Completed",
  },
  failed: {
    icon: AlertTriangleIcon,
    tone: "text-destructive",
    label: "Failed",
  },
};

function eventTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/**
 * Timeline of what the generator did and why — chunk completions, library
 * grounding checks, repairs, and instruction-guard rejections — so the user
 * has a running history instead of a vanishing toast.
 */
export function GenerationEventTimeline({
  events,
  isBusy = false,
  maxHeight = "h-44",
}: {
  events: GenerationEvent[];
  isBusy?: boolean;
  maxHeight?: string;
}) {
  if (events.length === 0 && !isBusy) return null;
  return (
    <div
      className={cn(
        "flex flex-col overflow-y-auto rounded-lg border border-border/60 bg-background/40 px-2 py-1.5 text-xs",
        maxHeight,
      )}
      role="log"
      aria-label="Generation activity"
    >
      {events.length === 0 && isBusy ? (
        <span className="flex items-center gap-1.5 px-1 py-0.5 text-muted-foreground">
          <Loader2Icon className="size-3 animate-spin" aria-hidden />
          Starting generation…
        </span>
      ) : null}
      {events.map((event, index) => {
        const presentation = EVENT_PRESENTATION[event.type] ?? {
          icon: CircleAlertIcon,
          tone: "text-muted-foreground",
          label: event.type,
        };
        const Icon = presentation.icon;
        const isGuard = event.type === "guard_rejected";
        return (
          <div
            key={`${event.at}-${index}`}
            className={cn(
              "flex items-start gap-1.5 px-1 py-0.5",
              isGuard && "rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1",
            )}
          >
            <Icon className={cn("mt-0.5 size-3 shrink-0", presentation.tone)} aria-hidden />
            <span className="min-w-0 flex-1">
              {isGuard ? (
                // The guard message is a full actionable sentence — show it
                // directly, it IS the point.
                <span className="text-foreground leading-snug">{event.message}</span>
              ) : (
                <>
                  <span className={cn("font-medium", presentation.tone)}>
                    {presentation.label}.
                  </span>{" "}
                  <span className="text-muted-foreground leading-snug">
                    {event.message}
                  </span>
                </>
              )}
            </span>
            <span className="mt-0.5 shrink-0 tabular-nums text-[10px] text-muted-foreground/70">
              {eventTime(event.at)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
