"use client";

import { useCallback, useMemo, useState } from "react";
import { Brain } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { DialogFooter } from "@/shared/components/ui/dialog";
import {
  StructureConfigPanel,
  type StructureConfigPanelState,
} from "./structure-config-panel";
import {
  TemplateReviewWarnings,
  filterActionableReviewItems,
} from "./template-review-warnings";
import { MapTableLoopDialog } from "./template-map-table-dialog";
import { TemplatePreviewPane } from "./template-preview-pane";
import type {
  LockedFieldsState,
  TemplateClassification,
  TemplateNeedsReviewItem,
} from "@/modules/templates/types/template-classification";
import type { TemplateLoop, TemplateStructure } from "@/modules/templates/types/template-structure";

export type UploadTemplateStructureReviewStepProps = {
  formAction: (formData: FormData) => void;
  createdTemplateId: string;
  classification: TemplateClassification | null;
  analyzeError: string | null;
  totalVars: number;
  totalLoops: number;
  totalLocked: number;
  initialStructure: {
    structure: TemplateStructure;
    lockedFields: LockedFieldsState;
    defaultFields: LockedFieldsState;
  };
  onSkip: () => void;
};

export function UploadTemplateStructureReviewStep({
  formAction,
  createdTemplateId,
  classification,
  analyzeError,
  totalVars,
  totalLoops,
  totalLocked,
  initialStructure,
  onSkip,
}: UploadTemplateStructureReviewStepProps) {
  const [configState, setConfigState] =
    useState<StructureConfigPanelState | null>(null);
  const [mapDialogItem, setMapDialogItem] =
    useState<TemplateNeedsReviewItem | null>(null);
  const [isMapDialogOpen, setIsMapDialogOpen] = useState(false);

  const previewState = configState ?? initialStructure;

  // Live structure —— the state the panel mutates (not the frozen initial value).
  const liveStructure: TemplateStructure =
    configState?.structure ?? initialStructure.structure ?? {
      variables: [],
      loops: [],
    };
  const removedBlocks = useMemo(
    () => new Set(liveStructure.removeBlocks ?? []),
    [liveStructure],
  );

  // Hide stale "unmapped-table" flags whose block ended up mapped (signature
  // variables attach after the flag is raised during enrichment).
  const reviewItems = useMemo(() => {
    const items = classification?.needsReview ?? [];
    return filterActionableReviewItems(items, liveStructure);
  }, [classification, liveStructure]);

  const toggleRemovedBlock = useCallback(
    (blockId: string) => {
      const currentStructure: TemplateStructure =
        configState?.structure ?? initialStructure.structure ?? {
          variables: [],
          loops: [],
        };
      const currentLocked: LockedFieldsState =
        (configState?.lockedFields ?? initialStructure.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults: LockedFieldsState =
        (configState?.defaultFields ?? initialStructure.defaultFields ?? {}) as LockedFieldsState;
      const next = new Set(currentStructure.removeBlocks ?? []);
      if (next.has(blockId)) {
        next.delete(blockId);
      } else {
        next.add(blockId);
      }
      setConfigState({
        structure: { ...currentStructure, removeBlocks: [...next] },
        lockedFields: currentLocked,
        defaultFields: currentDefaults,
      });
    },
    [configState, initialStructure],
  );

  const handleMapLoop = useCallback((item: TemplateNeedsReviewItem) => {
    setMapDialogItem(item);
    setIsMapDialogOpen(true);
  }, []);

  const handleConfirmMap = useCallback(
    (loop: TemplateLoop) => {
      const currentStructure: TemplateStructure =
        configState?.structure ?? initialStructure.structure ?? {
          variables: [],
          loops: [],
        };
      const currentLocked: LockedFieldsState =
        (configState?.lockedFields ?? initialStructure.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults: LockedFieldsState =
        (configState?.defaultFields ?? initialStructure.defaultFields ?? {}) as LockedFieldsState;
      // Mapping a table as a loop must ALSO clear every other claim on it:
      // removeBlocks (deletion) and variables' regionTables (region variables
      // delete their owned tables when rendering, which would silently kill
      // the loop). User intent wins.
      const mappedBlockId = (loop.source as { tableBlockId?: string } | undefined)?.tableBlockId;
      const nextRemoveBlocks = (currentStructure.removeBlocks ?? []).filter(
        (b) => b !== mappedBlockId,
      );
      const nextVariables = (currentStructure.variables ?? []).map((v) => {
        const rt = (v.source as { regionTables?: string[] } | undefined)?.regionTables;
        if (!mappedBlockId || !Array.isArray(rt) || rt.length === 0) return v;
        const next = rt.filter((t) => t !== mappedBlockId);
        return next.length === rt.length
          ? v
          : { ...v, source: { ...(v.source as Record<string, unknown>), regionTables: next } };
      });
      setConfigState({
        structure: {
          ...currentStructure,
          variables: nextVariables,
          removeBlocks: nextRemoveBlocks,
          loops: [
            ...(currentStructure.loops ?? []),
            loop as TemplateStructure["loops"][number],
          ],
        },
        lockedFields: currentLocked,
        defaultFields: currentDefaults,
      });
      setIsMapDialogOpen(false);
      setMapDialogItem(null);
    },
    [configState, initialStructure],
  );

  return (
    <form
      action={formAction}
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-6">
        {classification ? (
          <div className="flex items-center gap-2 rounded-lg bg-primary/5 px-3 py-2 shrink-0">
            <Brain className="size-4 text-primary shrink-0" />
            <span className="text-sm font-medium text-foreground">
              AI Detected
            </span>
            <div className="flex gap-1.5 ml-auto">
              <Badge variant="secondary" className="h-5 text-xs">
                {totalVars} fields
              </Badge>
              <Badge variant="secondary" className="h-5 text-xs">
                {totalLoops} loops
              </Badge>
              <Badge variant="secondary" className="h-5 text-xs">
                {totalLocked} locked
              </Badge>
            </div>
          </div>
        ) : null}

        {analyzeError ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive shrink-0"
          >
            <span className="min-w-0 flex-1">{analyzeError}</span>
          </div>
        ) : null}

        <TemplateReviewWarnings
          items={reviewItems}
          isRemoved={(id) => removedBlocks.has(id)}
          onToggleRemoveBlock={toggleRemovedBlock}
          onMapLoop={handleMapLoop}
        />

        <StructureConfigPanel
          key={createdTemplateId || "pending"}
          structure={initialStructure.structure}
          structureOverrides={{
            removeBlocks: [...removedBlocks],
            loops: configState?.structure?.loops ?? initialStructure.structure.loops ?? [],
          }}
          lockedFields={initialStructure.lockedFields}
          defaultFields={initialStructure.defaultFields}
          onStateChange={setConfigState}
        />
        {classification ? (
          <input
            type="hidden"
            name="classification"
            value={JSON.stringify(classification)}
          />
        ) : null}

        <TemplatePreviewPane
          templateId={createdTemplateId}
          structure={previewState.structure}
          lockedFields={previewState.lockedFields}
          defaultFields={previewState.defaultFields}
        />
      </div>

      <DialogFooter className="m-0! shrink-0 border-t bg-muted/50 p-4 flex sm:flex-row sm:justify-end gap-2">
        <Button type="button" variant="outline" onClick={onSkip}>
          Skip (Manual)
        </Button>
        <Button type="submit">Save Configuration</Button>
      </DialogFooter>

      <MapTableLoopDialog
        open={isMapDialogOpen}
        item={mapDialogItem}
        onOpenChange={setIsMapDialogOpen}
        onCreateLoop={handleConfirmMap}
      />
    </form>
  );
}
