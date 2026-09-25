"use client";

import type { Dispatch, SetStateAction } from "react";

import { Sheet, SheetContent, SheetTitle } from "@/shared/components/ui/sheet";
import { DraftPreviewPane } from "./draft-preview-pane";
import type { useDraftSyllabusDraftActions } from "@/modules/syllabus/hooks/use-draft-syllabus-draft-actions";

type DraftActions = ReturnType<typeof useDraftSyllabusDraftActions>;

export function DraftSyllabusPreviewPanels({
  isSplitPreviewOpen,
  setIsSplitPreviewOpen,
  isPreviewDocked,
  panelsMounted,
  previewUrl,
  previewError,
  isPreviewing,
  onRefresh,
}: {
  isSplitPreviewOpen: boolean;
  setIsSplitPreviewOpen: Dispatch<SetStateAction<boolean>>;
  isPreviewDocked: boolean;
  panelsMounted: boolean;
  previewUrl: DraftActions["previewUrl"];
  previewError: DraftActions["previewError"];
  isPreviewing: DraftActions["isPreviewing"];
  onRefresh: DraftActions["handlePreview"];
}) {
  return (
    <>
      {isSplitPreviewOpen && isPreviewDocked && (
        <DraftPreviewPane
          previewUrl={previewUrl}
          isPreviewing={isPreviewing}
          error={previewError}
          onRefresh={onRefresh}
          onClose={() => setIsSplitPreviewOpen(false)}
          className="lg:w-1/2"
        />
      )}

      {!isPreviewDocked && panelsMounted && (
        <Sheet open={isSplitPreviewOpen} onOpenChange={setIsSplitPreviewOpen}>
          <SheetContent
            side="right"
            showCloseButton={false}
            className="w-full gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
          >
            <SheetTitle className="sr-only">Live Document Preview</SheetTitle>
            <DraftPreviewPane
              previewUrl={previewUrl}
              isPreviewing={isPreviewing}
              error={previewError}
              onRefresh={onRefresh}
              onClose={() => setIsSplitPreviewOpen(false)}
            />
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}
