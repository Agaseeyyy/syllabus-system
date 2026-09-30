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
                <span className="inline-flex">
                  <Button
                    type="button"
                    onClick={onSubmit}
                    disabled={isSubmitting || isSaving}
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
              <TooltipContent sideOffset={8} className="max-w-64">
                {incompleteSections.length > 0 ? (
                  <span>
                    <span className="font-medium">These sections have empty fields:</span>
                    <span className="mt-1 block">
                      {incompleteSections.slice(0, 6).join(", ")}
                      {incompleteSections.length > 6
                        ? ` and ${incompleteSections.length - 6} more`
                        : ""}
                    </span>
                    <span className="mt-1 block">
                      You can still submit. The reviewer can send the syllabus back if a required
                      part is missing.
                    </span>
                  </span>
                ) : (
                  "Submit syllabus to the program chair for review."
                )}
              </TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      </div>
    </div>
  );
}
