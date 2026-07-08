"use client";
import {
  RepositoryCompareDialog,
  type CompareCandidate,
} from "@/shared/components/misc/repository-compare-dialog";
import { Button } from "@/shared/components/ui/button";
import { ArrowDownUpIcon, SquareCenterlineDashedHorizontal } from "lucide-react";

type RepositoryDocumentViewerToolbarProps = {
  isCompareMode: boolean;
  syncScrollEnabled: boolean;
  onSyncScrollToggle: () => void;
  compareConfig?: {
    currentId: string;
    currentCourseCode?: string;
    candidates: CompareCandidate[];
  };
};

export function RepositoryDocumentViewerToolbar({
  isCompareMode,
  syncScrollEnabled,
  onSyncScrollToggle,
  compareConfig,
}: RepositoryDocumentViewerToolbarProps) {
  return (
    <div className="flex shrink-0 items-center justify-end gap-2 border-b bg-background px-3 py-2 z-10">
      {isCompareMode ? (
        <Button
          type="button"
          variant={syncScrollEnabled ? "secondary" : "outline"}
          size="sm"
          onClick={onSyncScrollToggle}
        >
          <ArrowDownUpIcon className="size-4" />
          {syncScrollEnabled ? "Sync Scroll On" : "Sync Scroll Off"}
        </Button>
      ) : null}
      {compareConfig ? (
        <RepositoryCompareDialog
          currentId={compareConfig.currentId}
          currentCourseCode={compareConfig.currentCourseCode}
          candidates={compareConfig.candidates}
          trigger={
            <Button variant="outline" size="sm">
              <SquareCenterlineDashedHorizontal size="sm" />
              Compare
            </Button>
          }
        />
      ) : null}
    </div>
  );
}