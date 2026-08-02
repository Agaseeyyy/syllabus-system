import type { ReactNode } from "react";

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
          </Button>
          <Button type="button" onClick={onSave} disabled={isSaving}>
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
