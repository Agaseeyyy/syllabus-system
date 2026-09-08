import type { ReactNode } from "react";

import { ChevronLeftIcon, ChevronRightIcon, SaveIcon, SendIcon } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { Spinner } from "@/shared/components/ui/spinner";

type DraftNavigationFooterProps = {
  canGoPrevious: boolean;
  canGoNext: boolean;
  isSaving: boolean;
  hasChanges: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onSave: () => void;
  assistantTrigger?: ReactNode;
  readOnly?: boolean;
  onSubmit?: () => void;
  isSubmitting?: boolean;
  overallProgress?: number;
  incompleteSections?: string[];
  status?: string;
};

export function DraftNavigationFooter({
  canGoPrevious,
  canGoNext,
  isSaving,
  hasChanges,
  onPrevious,
  onNext,
  onSave,
  assistantTrigger,
  readOnly = false,
  onSubmit,
  isSubmitting = false,
  overallProgress = 0,
  incompleteSections = [],
  status,
}: DraftNavigationFooterProps) {
  return (
    <div className="border-t border-border bg-background px-4 sm:px-6 lg:px-8 py-3">
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onPrevious}
            disabled={!canGoPrevious}
          >
            <ChevronLeftIcon data-icon="inline-start" />
            Previous
          </Button>
          {assistantTrigger}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onNext}
            disabled={!canGoNext}
          >
            Next
            <ChevronRightIcon data-icon="inline-end" />
          </Button>

          <Button type="button" variant="outline" onClick={onSave} disabled={isSaving || readOnly}>
            <SaveIcon data-icon="inline-start" />
            {isSaving
              ? "Saving…"
              : hasChanges
                ? "Save Changes"
                : "Save Draft"}
          </Button>

          {!readOnly && onSubmit && status !== "PENDING" && status !== "APPROVED" ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={overallProgress !== 100 ? 0 : undefined} className="inline-flex">
                  <Button
                    type="button"
                    variant={overallProgress === 100 ? "default" : "outline"}
                    onClick={onSubmit}
                    disabled={overallProgress !== 100 || isSubmitting || isSaving}
                    className="gap-1.5 font-medium"
                  >
                    {isSubmitting ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <SendIcon className="size-3.5" />
                    )}
                    <span>Submit for Review</span>
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent
                sideOffset={8}
                className="max-w-72 border border-border bg-popover text-popover-foreground shadow-md"
              >
                {overallProgress === 100 ? (
                  "Submit syllabus to the program chair for review."
                ) : incompleteSections.length > 0 ? (
                  <span>
                    <span className="font-medium">Finish these sections before submitting:</span>
                    <span className="mt-1 block text-muted-foreground">
                      {incompleteSections.slice(0, 6).join(", ")}
                      {incompleteSections.length > 6
                        ? ` and ${incompleteSections.length - 6} more`
                        : ""}
                    </span>
                  </span>
                ) : (
                  `Complete all sections before submission (${overallProgress}% completed).`
                )}
              </TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      </div>
    </div>
  );
}
