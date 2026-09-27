"use client";

import { Bot } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { cn } from "@/shared/utils/utils";

type WorkspaceHeaderAiToggleProps = {
  isOpen: boolean;
  isGenerating: boolean;
  pendingCount: number;
  onToggle: () => void;
};

export function WorkspaceHeaderAiToggle({
  isOpen,
  isGenerating,
  pendingCount,
  onToggle,
}: WorkspaceHeaderAiToggleProps) {
  const hasPending = pendingCount > 0;
  const label = isGenerating
    ? "Generating…"
    : hasPending
      ? `Review ${pendingCount}`
      : "SAM";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="outline-toggle"
          onClick={onToggle}
          data-state={isOpen ? "on" : "off"}
          aria-label={isOpen ? "Close SAM" : "Open SAM"}
          className="relative cursor-pointer"
        >
          {isGenerating ? (
            <Spinner className="size-4" />
          ) : (
            <Bot
              className={cn(
                "size-4",
                !isOpen && hasPending && "text-primary animate-pulse",
              )}
            />
          )}
          <span className="hidden sm:inline">{label}</span>
          {hasPending && (
            <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-background sm:hidden" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent sideOffset={8}>
        {isGenerating
          ? "AI is drafting content…"
          : hasPending
            ? `Review ${pendingCount} pending AI suggestion${pendingCount === 1 ? "" : "s"}.`
            : isOpen
              ? "Close SAM"
              : "Open SAM"}
      </TooltipContent>
    </Tooltip>
  );
}
