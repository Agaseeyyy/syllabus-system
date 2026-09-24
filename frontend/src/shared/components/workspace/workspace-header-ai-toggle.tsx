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
  hasPending: boolean;
  onToggle: () => void;
};

export function WorkspaceHeaderAiToggle({
  isOpen,
  isGenerating,
  hasPending,
  onToggle,
}: WorkspaceHeaderAiToggleProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onToggle}
          aria-label={isOpen ? "Close SAM" : "Open SAM"}
          className={cn(
            "size-8 cursor-pointer relative",
            isOpen && "bg-primary/10 text-primary border border-primary/20",
          )}
        >
          {isGenerating ? (
            <Spinner className="size-4 text-primary" />
          ) : (
            <Bot
              className={cn(
                "size-4",
                isOpen
                  ? "text-primary"
                  : hasPending
                    ? "text-primary animate-pulse"
                    : "text-muted-foreground hover:text-foreground",
              )}
            />
          )}
          {hasPending && (
            <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-background" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent sideOffset={8}>
        {isGenerating
          ? "AI is drafting content…"
          : hasPending
            ? "Review pending AI suggestions."
            : isOpen
              ? "Close SAM"
              : "Open SAM"}
      </TooltipContent>
    </Tooltip>
  );
}
