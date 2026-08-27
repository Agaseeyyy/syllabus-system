import type { ReactNode } from "react";

import { ChevronLeftIcon, ChevronRightIcon, SaveIcon } from "lucide-react";

import { Button } from "@/shared/components/ui/button";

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
}: DraftNavigationFooterProps) {
  return (
    <div className="border-t bg-background px-4 py-3">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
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
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onNext}
            disabled={!canGoNext}
          >
            Next
            <ChevronRightIcon data-icon="inline-end" />
          </Button>
          <Button type="button" onClick={onSave} disabled={isSaving || readOnly}>
            <SaveIcon data-icon="inline-start" />
            {isSaving
              ? "Saving..."
              : hasChanges
                ? "Save Changes"
                : "Save Draft"}
          </Button>
        </div>
      </div>
    </div>
  );
}
