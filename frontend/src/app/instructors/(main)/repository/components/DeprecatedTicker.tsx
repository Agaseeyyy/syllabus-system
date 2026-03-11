"use client";

import { useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import type { ArchiveItem } from "../types";

interface DeprecatedTickerProps {
  items: ArchiveItem[];
}

export function DeprecatedTicker({ items }: DeprecatedTickerProps) {
  const [dismissed, setDismissed] = useState(false);

  const deprecated = items.filter((item) => item.status === "Deprecated");

  if (deprecated.length === 0 || dismissed) return null;

  // Triplicate so the scroll loop is seamless
  const tickerItems = [...deprecated, ...deprecated, ...deprecated];

  return (
    <Alert
      variant="destructive"
      className="rounded-none border-x-0 border-t-0 border-b border-destructive/30 bg-destructive/10 py-0 px-0 gap-0"
    >
      <AlertDescription className="flex items-stretch w-full overflow-hidden text-destructive">
        {/* Fixed left label */}
        <div className="flex items-center gap-2 shrink-0 px-3 py-2 bg-destructive/15 border-r border-destructive/30">
          <AlertTriangle className="size-3.5 shrink-0 text-destructive" />
          <Badge
            variant="outline"
            className="border-destructive/40 bg-transparent text-destructive text-[10px] font-bold uppercase tracking-wider px-1.5 py-0"
          >
            Pending Deletion
          </Badge>
        </div>

        {/* Scrolling ticker */}
        <div className="flex-1 overflow-hidden py-2 min-w-0">
          <div className="flex animate-ticker gap-10 w-max">
            {tickerItems.map((item, index) => (
              <span
                key={`${item.id}-${index}`}
                className={cn(
                  "flex items-center gap-2 text-xs text-destructive whitespace-nowrap",
                )}
              >
                <span className="font-mono font-bold">{item.courseCode}</span>
                <Separator
                  orientation="vertical"
                  className="h-3 bg-destructive/40"
                />
                <span className="text-destructive/80">{item.courseTitle}</span>
                <Separator
                  orientation="vertical"
                  className="h-3 bg-destructive/30"
                />
                <span className="text-destructive/60 italic">
                  will be deleted in 60 days
                </span>
              </span>
            ))}
          </div>
        </div>

        {/* Dismiss button */}
        <AlertAction className="static flex items-center pr-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setDismissed(true)}
            className="size-7 text-destructive/60 hover:text-destructive hover:bg-destructive/15"
            aria-label="Dismiss warning"
          >
            <X className="size-3.5" />
          </Button>
        </AlertAction>
      </AlertDescription>
    </Alert>
  );
}
