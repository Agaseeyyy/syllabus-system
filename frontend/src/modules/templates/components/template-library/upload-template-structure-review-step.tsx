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
import { spotClassifyBlockAction } from "@/modules/templates/actions/spot-classify-block.action";
import { toast } from "sonner";
import type {
  LockedFieldsState,
  TemplateClassification,
  TemplateNeedsReviewItem,
  TemplateSemanticStructure,
} from "@/modules/templates/types/template-classification";
import type { TemplateLoop, TemplateStructure } from "@/modules/templates/types/template-structure";

export type UploadTemplateStructureReviewStepProps = {
  formAction: (formData: FormData) => void;
  createdTemplateId: string;
  classification: TemplateClassification | null;
  semanticStructure?: TemplateSemanticStructure | null;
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
  semanticStructure,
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
  const [spotClassifyingBlockId, setSpotClassifyingBlockId] = useState<string | null>(null);
  const [staticBlocks, setStaticBlocks] = useState<Set<string>>(new Set());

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

  // Hide stale "unmapped-table" flags whose block ended up mapped or marked static.
  const reviewItems = useMemo(() => {
    const items = (classification?.needsReview ?? []).filter(
      (item) => !item.blockId || !staticBlocks.has(item.blockId),
    );
    return filterActionableReviewItems(items, liveStructure);
  }, [classification, liveStructure, staticBlocks]);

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

  const handleKeepStatic = useCallback(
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

      const nextRemoveBlocks = (currentStructure.removeBlocks ?? []).filter((b) => b !== blockId);
      const nextLoops = (currentStructure.loops ?? []).filter(
        (l) => (l.source as { tableBlockId?: string } | undefined)?.tableBlockId !== blockId,
      );
      const nextVariables = (currentStructure.variables ?? []).map((v) => {
        const rt = (v.source as { regionTables?: string[] } | undefined)?.regionTables;
        if (!Array.isArray(rt) || rt.length === 0) return v;
        const next = rt.filter((t) => t !== blockId);
        return next.length === rt.length
          ? v
          : { ...v, source: { ...(v.source as Record<string, unknown>), regionTables: next } };
      });

      setStaticBlocks((prev) => new Set([...prev, blockId]));
      setConfigState({
        structure: {
          ...currentStructure,
          variables: nextVariables,
          removeBlocks: nextRemoveBlocks,
          loops: nextLoops,
        },
        lockedFields: currentLocked,
        defaultFields: currentDefaults,
      });
      toast.success("Table marked as Static (untouched in document)");
    },
    [configState, initialStructure],
  );

  const handleMakeVariable = useCallback(
    (blockId: string, customInfo?: { name?: string; label?: string; sectionTitle?: string }) => {
      const currentStructure: TemplateStructure =
        configState?.structure ?? initialStructure.structure ?? {
          variables: [],
          loops: [],
        };
      const currentLocked: LockedFieldsState =
        (configState?.lockedFields ?? initialStructure.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults: LockedFieldsState =
        (configState?.defaultFields ?? initialStructure.defaultFields ?? {}) as LockedFieldsState;

      const baseLabel = customInfo?.label || "Section Content";
      const slug =
        customInfo?.name ||
        baseLabel
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "") ||
        "section_content";

      const nextRemoveBlocks = (currentStructure.removeBlocks ?? []).filter((b) => b !== blockId);
      const nextLoops = (currentStructure.loops ?? []).filter(
        (l) => (l.source as { tableBlockId?: string } | undefined)?.tableBlockId !== blockId,
      );

      const newVar: TemplateStructure["variables"][number] = {
        name: slug,
        label: baseLabel,
        locked: false,
        binding: "user_input",
        richText: true,
        aiConfig: {
          enabled: true,
          promptHint: "Draft this section's content as text or HTML tables.",
        },
        source: {
          blockId: blockId,
          regionTables: [blockId],
          sectionTitle: customInfo?.sectionTitle || "General Fields",
        },
      };

      setStaticBlocks((prev) => new Set([...prev, blockId]));
      setConfigState({
        structure: {
          ...currentStructure,
          variables: [...(currentStructure.variables ?? []).filter((v) => v.name !== slug), newVar],
          removeBlocks: nextRemoveBlocks,
          loops: nextLoops,
        },
        lockedFields: currentLocked,
        defaultFields: currentDefaults,
      });
      toast.success(`Converted table to Field "${baseLabel}"`);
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
      const mappedBlockId = (loop.source as { tableBlockId?: string } | undefined)?.tableBlockId;
      const nextRemoveBlocks = (currentStructure.removeBlocks ?? []).filter(
        (b) => b !== mappedBlockId,
      );
      const nextVariables = (currentStructure.variables ?? [])
        .filter((v) => {
          if (v.name === loop.name) return false;
          const bid = (v.source as { blockId?: string } | undefined)?.blockId;
          if (bid && bid === mappedBlockId) return false;
          const rt = (v.source as { regionTables?: string[] } | undefined)?.regionTables;
          if (Array.isArray(rt) && rt.length === 1 && rt[0] === mappedBlockId) return false;
          return true;
        })
        .map((v) => {
          const rt = (v.source as { regionTables?: string[] } | undefined)?.regionTables;
          if (!mappedBlockId || !Array.isArray(rt) || rt.length === 0) return v;
          const next = rt.filter((t) => t !== mappedBlockId);
          return next.length === rt.length
            ? v
            : { ...v, source: { ...(v.source as Record<string, unknown>), regionTables: next } };
        });
      const originalVar = (currentStructure.variables ?? []).find(
        (v) => v.name === loop.name || (v.source as { blockId?: string })?.blockId === mappedBlockId,
      );
      const originalEndBlockId = (originalVar?.source as { endBlockId?: string } | undefined)?.endBlockId;

      const enrichedLoop: TemplateStructure["loops"][number] = {
        ...(loop as TemplateStructure["loops"][number]),
        source: {
          ...((loop.source as Record<string, unknown>) ?? {}),
          tableBlockId: mappedBlockId,
          endBlockId: originalEndBlockId || (loop.source as { endBlockId?: string })?.endBlockId,
        },
      };

      const nextLoops = [
        ...(currentStructure.loops ?? []).filter((l) => l.name !== loop.name),
        enrichedLoop,
      ];
      if (mappedBlockId) {
        setStaticBlocks((prev) => new Set([...prev, mappedBlockId]));
      }
      setConfigState({
        structure: {
          ...currentStructure,
          variables: nextVariables,
          removeBlocks: nextRemoveBlocks,
          loops: nextLoops,
        },
        lockedFields: currentLocked,
        defaultFields: currentDefaults,
      });
      setIsMapDialogOpen(false);
      setMapDialogItem(null);
      toast.success(`Configured Dynamic Table "${loop.label || loop.name}"`);
    },
    [configState, initialStructure],
  );

  const handleSpotClassify = useCallback(
    async (item: TemplateNeedsReviewItem) => {
      if (!item.blockId) return;
      setSpotClassifyingBlockId(item.blockId);
      try {
        const res = await spotClassifyBlockAction({
          templateId: createdTemplateId,
          blockId: item.blockId,
          tableData: {
            blockId: item.blockId,
            headerTexts: item.headerTexts,
            rows: item.rows,
            cols: item.cols,
          },
        });
        if (res.success && res.data) {
          const { mode, label, name, sectionTitle, fields, reason, templateRowIndex: resTemplateRowIndex } = res.data;
          if (mode === "static") {
            handleKeepStatic(item.blockId);
            toast.info(`AI detected as Static Table: ${reason}`);
          } else if (mode === "variable") {
            handleMakeVariable(item.blockId, { name, label, sectionTitle });
            toast.info(`AI detected as Field: ${reason}`);
          } else if (mode === "loop") {
            const templateRowIndex = Number.isInteger(resTemplateRowIndex)
              ? resTemplateRowIndex!
              : ((item.headerRowIndex ?? 0) + 1);
            handleConfirmMap({
              name: name || "table_loop",
              label: label || "Dynamic Table",
              source: { tableBlockId: item.blockId, templateRowIndex },
              fields:
                fields.length > 0
                  ? fields
                  : (item.headerTexts ?? []).map((h, i) => ({
                      name: h.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || `col_${i + 1}`,
                      label: h,
                      cellIndex: i,
                    })),
              rendering: { rowMode: "repeat" },
            });
            toast.info(`AI mapped as Dynamic Table: ${reason}`);
          }
        } else {
          toast.error(res.errors?.api?.[0] || "Failed to analyze table");
        }
      } catch (err) {
        console.error("Spot classify error:", err);
        toast.error("An error occurred while analyzing table");
      } finally {
        setSpotClassifyingBlockId(null);
      }
    },
    [createdTemplateId, handleKeepStatic, handleMakeVariable, handleConfirmMap],
  );

  const handleReclassifyVariableToLoop = useCallback(
    (v: TemplateStructure["variables"][number]) => {
      const targetTableId =
        (v.source as { regionTables?: string[] } | undefined)?.regionTables?.[0] ||
        ((v.source as { blockId?: string } | undefined)?.blockId?.startsWith("tbl_")
          ? (v.source as { blockId?: string } | undefined)?.blockId
          : undefined);

      const tableSec =
        targetTableId && semanticStructure?.sections
          ? semanticStructure.sections.find((s) => s.blockId === targetTableId && s.type === "table")
          : null;

      const blockId = targetTableId || (v.source as { blockId?: string })?.blockId || v.name;
      const rawHeaders =
        tableSec?.headerTexts && tableSec.headerTexts.length > 0
          ? tableSec.headerTexts
          : [v.label || v.name];

      const headerRowIndex = tableSec?.headerRowIndex ?? 0;
      const rows = tableSec?.rows ?? 3;
      const cols = tableSec?.cols ?? rawHeaders.length;

      setMapDialogItem({
        kind: "reclassify-to-table",
        blockId,
        headerTexts: rawHeaders,
        headerRowIndex,
        rows,
        cols,
        message: `Configure "${v.label || v.name}" as a Dynamic Table`,
      });
      setIsMapDialogOpen(true);
    },
    [semanticStructure],
  );

  const handleReclassifyVariableToStatic = useCallback(
    (variableName: string) => {
      const currentStructure =
        configState?.structure ?? initialStructure.structure ?? { variables: [], loops: [] };
      const currentLocked =
        (configState?.lockedFields ?? initialStructure.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults =
        (configState?.defaultFields ?? initialStructure.defaultFields ?? {}) as LockedFieldsState;
      const v = (currentStructure.variables ?? []).find((item) => item.name === variableName);
      const targetBlockId = (v?.source as { blockId?: string })?.blockId;
      const nextVars = (currentStructure.variables ?? []).filter((item) => item.name !== variableName);
      const nextRemove = (currentStructure.removeBlocks ?? []).filter((b) => b !== targetBlockId);

      if (targetBlockId) setStaticBlocks((prev) => new Set([...prev, targetBlockId]));
      setConfigState({
        structure: {
          ...currentStructure,
          variables: nextVars,
          removeBlocks: nextRemove,
        },
        lockedFields: currentLocked,
        defaultFields: currentDefaults,
      });
      toast.success(`Set "${v?.label || variableName}" as Static Text`);
    },
    [configState, initialStructure],
  );

  const handleReclassifyVariableToRemove = useCallback(
    (variableName: string) => {
      const currentStructure =
        configState?.structure ?? initialStructure.structure ?? { variables: [], loops: [] };
      const currentLocked =
        (configState?.lockedFields ?? initialStructure.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults =
        (configState?.defaultFields ?? initialStructure.defaultFields ?? {}) as LockedFieldsState;
      const v = (currentStructure.variables ?? []).find((item) => item.name === variableName);
      const targetBlockId = (v?.source as { blockId?: string })?.blockId;
      const endBlockId = (v?.source as { endBlockId?: string })?.endBlockId;
      const regionTables = (v?.source as { regionTables?: string[] })?.regionTables ?? [];
      const nextVars = (currentStructure.variables ?? []).filter((item) => item.name !== variableName);
      const blocksToAdd: string[] = [];
      if (targetBlockId) blocksToAdd.push(targetBlockId);
      if (regionTables.length > 0) blocksToAdd.push(...regionTables);

      if (targetBlockId?.startsWith("p_") && endBlockId?.startsWith("p_")) {
        const startNum = parseInt(targetBlockId.replace(/\D/g, ""), 10);
        const endNum = parseInt(endBlockId.replace(/\D/g, ""), 10);
        if (Number.isInteger(startNum) && Number.isInteger(endNum) && endNum >= startNum) {
          for (let i = startNum; i <= endNum; i++) {
            blocksToAdd.push(`p_${i}`);
          }
        }
      }

      const nextRemove = Array.from(
        new Set([...(currentStructure.removeBlocks ?? []), ...blocksToAdd]),
      );

      setConfigState({
        structure: {
          ...currentStructure,
          variables: nextVars,
          removeBlocks: nextRemove,
        },
        lockedFields: currentLocked,
        defaultFields: currentDefaults,
      });
      toast.success(`Marked "${v?.label || variableName}" for removal`);
    },
    [configState, initialStructure],
  );

  const handleSpotClassifyVariable = useCallback(
    async (variable: TemplateStructure["variables"][number]) => {
      const blockId = (variable.source as { blockId?: string })?.blockId || variable.name;
      setSpotClassifyingBlockId(blockId);
      try {
        const res = await spotClassifyBlockAction({
          templateId: createdTemplateId,
          blockId,
        });
        if (res.success && res.data) {
          const { mode, reason } = res.data;
          if (mode === "static") {
            handleReclassifyVariableToStatic(variable.name);
            toast.info(`AI detected as Static: ${reason}`);
          } else if (mode === "variable") {
            toast.info(`AI confirmed as Document Field: ${reason}`);
          } else if (mode === "loop") {
            handleReclassifyVariableToLoop(variable);
            toast.info(`AI suggests Dynamic Table: ${reason}`);
          }
        } else {
          toast.error(res.errors?.api?.[0] || "Failed to analyze field");
        }
      } catch (err) {
        console.error("Spot classify variable error:", err);
        toast.error("An error occurred while analyzing field");
      } finally {
        setSpotClassifyingBlockId(null);
      }
    },
    [createdTemplateId, handleReclassifyVariableToStatic, handleReclassifyVariableToLoop],
  );

  const handleReclassifyLoopToField = useCallback(
    (loop: TemplateStructure["loops"][number]) => {
      const currentStructure =
        configState?.structure ?? initialStructure.structure ?? { variables: [], loops: [] };
      const currentLocked =
        (configState?.lockedFields ?? initialStructure.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults =
        (configState?.defaultFields ?? initialStructure.defaultFields ?? {}) as LockedFieldsState;
      const tableBlockId = (loop.source as { tableBlockId?: string })?.tableBlockId;
      const originalVar = (initialStructure?.structure?.variables ?? []).find((v) => v.name === loop.name);
      const originalEndBlockId = (originalVar?.source as { endBlockId?: string } | undefined)?.endBlockId;
      const originalStartBlockId = (originalVar?.source as { blockId?: string } | undefined)?.blockId;
      const isTableBlock = tableBlockId && String(tableBlockId).startsWith("tbl_");

      const nextLoops = (currentStructure.loops ?? []).filter((l) => l.name !== loop.name);
      const newVar: TemplateStructure["variables"][number] = {
        name: loop.name,
        label: loop.label || loop.name,
        locked: false,
        binding: "user_input",
        richText: true,
        aiConfig: {
          enabled: true,
          promptHint: "Draft content for this section.",
        },
        source: {
          blockId: originalStartBlockId || tableBlockId,
          endBlockId: originalEndBlockId,
          regionTables: isTableBlock ? [tableBlockId] : undefined,
          sectionTitle: loop.label || loop.name,
        },
      };

      setConfigState({
        structure: {
          ...currentStructure,
          loops: nextLoops,
          variables: [...(currentStructure.variables ?? []).filter((v) => v.name !== loop.name), newVar],
          removeBlocks: (currentStructure.removeBlocks ?? []).filter((b) => b !== tableBlockId),
        },
        lockedFields: currentLocked,
        defaultFields: currentDefaults,
      });
      toast.success(`Converted table "${loop.label || loop.name}" to Document Field`);
    },
    [configState, initialStructure],
  );

  const handleReclassifyLoopToStatic = useCallback(
    (loop: TemplateStructure["loops"][number]) => {
      const currentStructure =
        configState?.structure ?? initialStructure.structure ?? { variables: [], loops: [] };
      const currentLocked =
        (configState?.lockedFields ?? initialStructure.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults =
        (configState?.defaultFields ?? initialStructure.defaultFields ?? {}) as LockedFieldsState;
      const tableBlockId = (loop.source as { tableBlockId?: string })?.tableBlockId;
      const nextLoops = (currentStructure.loops ?? []).filter((l) => l.name !== loop.name);
      const nextRemove = (currentStructure.removeBlocks ?? []).filter((b) => b !== tableBlockId);
      const nextVars = (currentStructure.variables ?? []).filter((v) => {
        if (v.name === loop.name) return false;
        const bid = (v.source as { blockId?: string } | undefined)?.blockId;
        if (bid === tableBlockId) return false;
        const rt = (v.source as { regionTables?: string[] } | undefined)?.regionTables;
        if (Array.isArray(rt) && tableBlockId && rt.includes(tableBlockId)) return false;
        return true;
      });

      if (tableBlockId) setStaticBlocks((prev) => new Set([...prev, tableBlockId]));
      setConfigState({
        structure: {
          ...currentStructure,
          loops: nextLoops,
          variables: nextVars,
          removeBlocks: nextRemove,
        },
        lockedFields: currentLocked,
        defaultFields: currentDefaults,
      });
      toast.success(`Set table "${loop.label || loop.name}" as Static Boilerplate`);
    },
    [configState, initialStructure],
  );

  const handleReclassifyLoopToRemove = useCallback(
    (loop: TemplateStructure["loops"][number]) => {
      const currentStructure =
        configState?.structure ?? initialStructure.structure ?? { variables: [], loops: [] };
      const currentLocked =
        (configState?.lockedFields ?? initialStructure.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults =
        (configState?.defaultFields ?? initialStructure.defaultFields ?? {}) as LockedFieldsState;
      const tableBlockId = (loop.source as { tableBlockId?: string })?.tableBlockId;
      const nextLoops = (currentStructure.loops ?? []).filter((l) => l.name !== loop.name);
      const nextRemove = Array.from(
        new Set([...(currentStructure.removeBlocks ?? []), tableBlockId].filter(Boolean)),
      ) as string[];

      setConfigState({
        structure: {
          ...currentStructure,
          loops: nextLoops,
          removeBlocks: nextRemove,
        },
        lockedFields: currentLocked,
        defaultFields: currentDefaults,
      });
      toast.success(`Marked table "${loop.label || loop.name}" for removal`);
    },
    [configState, initialStructure],
  );

  const handleEditLoop = useCallback((loop: TemplateStructure["loops"][number]) => {
    const tableBlockId = (loop.source as { tableBlockId?: string })?.tableBlockId;
    const templateRowIndex = (loop.source as { templateRowIndex?: number })?.templateRowIndex ?? 1;
    setMapDialogItem({
      kind: "edit-loop",
      blockId: tableBlockId,
      headerTexts: loop.fields.map((f) => f.label || f.name),
      headerRowIndex: Math.max(0, templateRowIndex - 1),
      rows: loop.maxRows ?? 5,
      cols: loop.fields.length,
      message: `Configuring "${loop.label || loop.name}"`,
    });
    setIsMapDialogOpen(true);
  }, []);

  const handleSpotClassifyLoop = useCallback(
    async (loop: TemplateStructure["loops"][number]) => {
      const blockId = (loop.source as { tableBlockId?: string })?.tableBlockId || loop.name;
      setSpotClassifyingBlockId(blockId);
      try {
        const res = await spotClassifyBlockAction({
          templateId: createdTemplateId,
          blockId,
        });
        if (res.success && res.data) {
          const { mode, reason } = res.data;
          if (mode === "static") {
            handleReclassifyLoopToStatic(loop);
            toast.info(`AI detected as Static Table: ${reason}`);
          } else if (mode === "variable") {
            handleReclassifyLoopToField(loop);
            toast.info(`AI detected as Field: ${reason}`);
          } else if (mode === "loop") {
            toast.info(`AI confirmed as Dynamic Table: ${reason}`);
          }
        } else {
          toast.error(res.errors?.api?.[0] || "Failed to analyze table");
        }
      } catch (err) {
        console.error("Spot classify loop error:", err);
        toast.error("An error occurred while analyzing table");
      } finally {
        setSpotClassifyingBlockId(null);
      }
    },
    [createdTemplateId, handleReclassifyLoopToStatic, handleReclassifyLoopToField],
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

        <StructureConfigPanel
          key={createdTemplateId || "pending"}
          structure={liveStructure}
          structureOverrides={{
            variables: liveStructure.variables ?? [],
            removeBlocks: [...removedBlocks],
            loops: liveStructure.loops ?? [],
          }}
          lockedFields={(configState?.lockedFields ?? initialStructure.lockedFields) as LockedFieldsState}
          defaultFields={(configState?.defaultFields ?? initialStructure.defaultFields) as LockedFieldsState}
          onStateChange={setConfigState}
          onReclassifyVariableToLoop={handleReclassifyVariableToLoop}
          onReclassifyVariableToStatic={handleReclassifyVariableToStatic}
          onReclassifyVariableToRemove={handleReclassifyVariableToRemove}
          onSpotClassifyVariable={handleSpotClassifyVariable}
          onReclassifyLoopToField={handleReclassifyLoopToField}
          onReclassifyLoopToStatic={handleReclassifyLoopToStatic}
          onReclassifyLoopToRemove={handleReclassifyLoopToRemove}
          onEditLoop={handleEditLoop}
          onSpotClassifyLoop={handleSpotClassifyLoop}
          spotClassifyingBlockId={spotClassifyingBlockId}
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
