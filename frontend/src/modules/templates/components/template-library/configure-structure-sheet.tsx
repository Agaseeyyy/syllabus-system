import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { FormSubmitButton } from "@/shared/components/forms/form-submit-button";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { cn } from "@/shared/utils/utils";
import { Eye, Loader2, Maximize2, Minimize2 } from "lucide-react";
import { toast } from "sonner";
import { StructureConfigPanel, type StructureConfigPanelState } from "./structure-config-panel";
import {
  TemplateReviewWarnings,
  filterActionableReviewItems,
} from "./template-review-warnings";
import { MapTableLoopDialog } from "./template-map-table-dialog";
import { TemplateFontProvider } from "@/modules/syllabus/components/editor/template-font-context";
import { TemplatePreviewPane } from "./template-preview-pane";
import { ProcessingStepProgress } from "@/shared/components/feedback/processing-step-progress";
import { analyzeTemplateById } from "@/modules/templates/actions/analyze-template-by-id.action";
import { spotClassifyBlockAction } from "@/modules/templates/actions/spot-classify-block.action";
import { getTemplateStructureAction } from "@/modules/templates/actions/get-template-structure.action";
import { configureStructure } from "@/modules/templates/actions/configure-structure.action";
import { useActionState, useCallback, useEffect, useMemo, useState } from "react";
import {
  classificationToStructureWithDefaults,
} from "@/modules/templates/utils/classification/template-classification";
import type {
  TemplateClassification,
  TemplateSemanticStructure,
  LockedFieldsState,
  TemplateNeedsReviewItem,
} from "@/modules/templates/types/template-classification";
import { compareStructures, type StructureDiff } from "@/modules/templates/utils/structure-diff";
import type {
  TemplateConfiguration,
  TemplateLoop,
  TemplateStructure,
} from "@/modules/templates/types/template-structure";
import {
  TemplateSheetBody,
  TemplateSheetEmptyState,
  TemplateSheetLoadingState,
} from "./template-sheet-state";
import { useTemplateConfiguration } from "@/modules/templates/hooks/use-template-configuration";
import type { TemplateConfigurationInitial } from "@/modules/templates/data/get-template-configuration";

type ConfigureStructureSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template: { id: string; name: string; updatedAt?: string };
  /** Structure config fetched server-side for the selected template. */
  initialConfiguration?: TemplateConfigurationInitial | null;
  onSaved?: () => void;
};

type LoadedTemplateConfiguration = TemplateConfiguration & {
  defaultFields: LockedFieldsState;
  classification: TemplateClassification | null;
  semanticStructure?: TemplateSemanticStructure | null;
};

export function ConfigureStructureSheet({
  open,
  onOpenChange,
  template,
  initialConfiguration,
  onSaved,
}: ConfigureStructureSheetProps) {
  const configureStructureActionWithId = configureStructure.bind(
    null,
    template.id,
  );
  const [state, action] = useActionState(
    configureStructureActionWithId,
    undefined,
  );
  const [configState, setConfigState] =
    useState<StructureConfigPanelState | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [isAiAnalyzingInitial, setIsAiAnalyzingInitial] = useState(false);
  const [reanalyzedConfig, setReanalyzedConfig] =
    useState<LoadedTemplateConfiguration | null>(null);
  const [configVersion, setConfigVersion] = useState(() => Date.now());
  const [diffSummary, setDiffSummary] = useState<StructureDiff | null>(null);
  const [previousLockedSnapshot, setPreviousLockedSnapshot] = useState<LockedFieldsState | null>(null);
  const [mapDialogItem, setMapDialogItem] = useState<TemplateNeedsReviewItem | null>(null);
  const [isMapDialogOpen, setIsMapDialogOpen] = useState(false);
  const [spotClassifyingBlockId, setSpotClassifyingBlockId] = useState<string | null>(null);
  const [staticBlocks, setStaticBlocks] = useState<Set<string>>(new Set());

  const hasInitialStructure = Boolean(
    (initialConfiguration?.structure?.variables?.length ?? 0) > 0 ||
      (initialConfiguration?.structure?.loops?.length ?? 0) > 0,
  );
  const savedStructure = useMemo(
    () => (hasInitialStructure ? (initialConfiguration?.structure ?? null) : null),
    [hasInitialStructure, initialConfiguration?.structure],
  );

  useEffect(() => {
    if (!open) {
      setReanalyzedConfig(null);
      setConfigState(null);
      setIsPreviewOpen(false);
      setIsFullscreen(false);
      setIsAiAnalyzingInitial(false);
      setDiffSummary(null);
      setPreviousLockedSnapshot(null);
      setSpotClassifyingBlockId(null);
      setStaticBlocks(new Set());
    }
  }, [open, template.id]);

  const loadConfiguration = useCallback(async (templateId: string) => {
    // 1. Fetch existing structure saved in database first
    const existing = await getTemplateStructureAction(templateId);
    if (existing.success && existing.structure) {
      const hasVariables = (existing.structure.variables?.length ?? 0) > 0;
      const hasLoops = (existing.structure.loops?.length ?? 0) > 0;
      if (hasVariables || hasLoops || existing.fileHasStructure) {
        return {
          structure: existing.structure,
          lockedFields: (existing.lockedFields ?? {}) as LockedFieldsState,
          defaultFields: (existing.lockedFields ?? {}) as LockedFieldsState,
          classification: null,
        };
      }
    }

    // 2. Only if template genuinely has no structure saved in DB, run AI analysis
    setIsAiAnalyzingInitial(true);
    try {
      const analyzeResult = await analyzeTemplateById(templateId);
      if (!analyzeResult.success || !analyzeResult.classification) return null;

      const config = classificationToStructureWithDefaults(
        analyzeResult.classification as TemplateClassification,
        (analyzeResult.semanticStructure ?? null) as TemplateSemanticStructure | null,
      );

      return {
        ...config,
        classification: analyzeResult.classification as TemplateClassification,
        semanticStructure: (analyzeResult.semanticStructure ?? null) as TemplateSemanticStructure | null,
      };
    } finally {
      setIsAiAnalyzingInitial(false);
    }
  }, []);

  const handleReanalyze = async () => {
    setIsReanalyzing(true);
    setConfigState(null);
    setIsPreviewOpen(false);
    setDiffSummary(null);
    try {
      const analyzeResult = await analyzeTemplateById(template.id);
      if (analyzeResult.success && analyzeResult.classification) {
        let newConfig = classificationToStructureWithDefaults(
          analyzeResult.classification as TemplateClassification,
          (analyzeResult.semanticStructure ?? null) as TemplateSemanticStructure | null,
        );

        // — anchored diff + lock retention —
        const prevStructure = baseConfig?.structure ?? null;
        const prevLocked = (baseConfig?.lockedFields ?? {}) as LockedFieldsState;
        if (prevStructure) {
          const diff = compareStructures(prevStructure, newConfig.structure);
          setDiffSummary(diff);
          setPreviousLockedSnapshot(prevLocked);

          // Build lookup for previous variables/loops to carry locked flags
          const prevVarsByName = new Map((prevStructure.variables ?? []).map((v) => [v.name, v] as const));
          const prevLoopsByName = new Map((prevStructure.loops ?? []).map((l) => [l.name, l] as const));

          // Carry locked flags into fresh structure for matched anchors
          const nextVars = (newConfig.structure.variables ?? []).map((v) => {
            const match = diff.matched.find((m) => m.kind === "variable" && m.nextName === v.name);
            if (match) {
              const prevV = prevVarsByName.get(match.prevName);
              if (prevV?.locked) return { ...v, locked: true };
            }
            return v;
          });
          const nextLoops = (newConfig.structure.loops ?? []).map((loop) => {
            const match = diff.matched.find((m) => m.kind === "loop" && m.nextName === loop.name);
            if (!match) return loop;
            const prevL = prevLoopsByName.get(match.prevName);
            if (!prevL) return loop;
            const prevFieldsByName = new Map((prevL.fields ?? []).map((f) => [f.name, f] as const));
            const nextFields = (loop.fields ?? []).map((f) => {
              const pf = prevFieldsByName.get(f.name);
              if (pf?.locked) return { ...f, locked: true };
              return f;
            });
            return { ...loop, fields: nextFields };
          });
          newConfig = {
            ...newConfig,
            structure: { ...newConfig.structure, variables: nextVars, loops: nextLoops as typeof nextLoops },
          };

          // Merge saved lockedFields values for retained anchors when target empty
          const mergedLocked: LockedFieldsState = { ...newConfig.lockedFields } as LockedFieldsState;
          const mergedDefaults: LockedFieldsState = { ...(newConfig.defaultFields ?? {}) } as LockedFieldsState;
          for (const m of diff.matched) {
            const prevVal = (prevLocked as Record<string, unknown>)[m.prevName];
            if (prevVal === undefined) continue;
            const nextVal = (mergedLocked as Record<string, unknown>)[m.nextName];
            const isNextEmpty =
              nextVal === undefined ||
              nextVal === "" ||
              (Array.isArray(nextVal) && nextVal.length === 0);
            if (!isNextEmpty) continue;
            // Keep previous string/array verbatim
            if (typeof prevVal === "string" || Array.isArray(prevVal)) {
              (mergedLocked as Record<string, unknown>)[m.nextName] = prevVal as string;
              if ((mergedDefaults as Record<string, unknown>)[m.nextName] === undefined) {
                (mergedDefaults as Record<string, unknown>)[m.nextName] = prevVal as string;
              }
            }
          }
          newConfig = { ...newConfig, lockedFields: mergedLocked, defaultFields: mergedDefaults };
        } else {
          setDiffSummary(null);
          setPreviousLockedSnapshot(null);
        }

        setReanalyzedConfig({
          ...newConfig,
          classification: analyzeResult.classification as TemplateClassification,
          semanticStructure: (analyzeResult.semanticStructure ?? null) as TemplateSemanticStructure | null,
        });
        setConfigVersion(Date.now());
        toast.success("Template structure re-analyzed with AI!");
      } else {
        toast.error(
          analyzeResult.errors?.api?.[0] ||
            analyzeResult.errors?.network?.[0] ||
            "Failed to re-analyze template with AI",
        );
      }
    } catch (err) {
      console.error("Re-analyze error:", err);
      toast.error("An error occurred while re-analyzing template.");
    } finally {
      setIsReanalyzing(false);
    }
  };

  const { data: loadedConfig, loading: fetchingConfig } =
    useTemplateConfiguration<LoadedTemplateConfiguration>({
      open: open && !hasInitialStructure,
      templateId: template.id,
      load: loadConfiguration,
    });

  const baseConfig = useMemo<LoadedTemplateConfiguration | null>(() => {
    if (hasInitialStructure && initialConfiguration) {
      return {
        structure: savedStructure ?? { variables: [], loops: [] },
        lockedFields: (initialConfiguration.lockedFields ?? {}) as LockedFieldsState,
        defaultFields: (initialConfiguration.lockedFields ?? {}) as LockedFieldsState,
        classification: null,
      };
    }
    return loadedConfig;
  }, [hasInitialStructure, initialConfiguration, savedStructure, loadedConfig]);

  const config = reanalyzedConfig ?? baseConfig;
  const loading = (!hasInitialStructure && fetchingConfig) || isReanalyzing;

  const effectiveStructure: TemplateStructure =
    configState?.structure ??
    config?.structure ?? { variables: [], loops: [] };
  const removedBlocks = useMemo(
    () => new Set(effectiveStructure.removeBlocks ?? []),
    [effectiveStructure],
  );

  // Hide stale "unmapped-table" flags whose block ended up mapped or marked static.
  const reviewItems = useMemo(() => {
    const items = (config?.classification?.needsReview ?? []).filter(
      (item) => !item.blockId || !staticBlocks.has(item.blockId),
    );
    return filterActionableReviewItems(items, effectiveStructure);
  }, [config, effectiveStructure, staticBlocks]);

  const toggleRemovedBlock = useCallback(
    (blockId: string) => {
      const currentStructure: TemplateStructure =
        configState?.structure ??
        config?.structure ?? { variables: [], loops: [] };
      const currentLocked: LockedFieldsState =
        (configState?.lockedFields ?? config?.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults: LockedFieldsState =
        (configState?.defaultFields ?? config?.defaultFields ?? {}) as LockedFieldsState;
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
    [configState, config],
  );

  const handleKeepStatic = useCallback(
    (blockId: string) => {
      const currentStructure: TemplateStructure =
        configState?.structure ??
        config?.structure ?? { variables: [], loops: [] };
      const currentLocked: LockedFieldsState =
        (configState?.lockedFields ?? config?.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults: LockedFieldsState =
        (configState?.defaultFields ?? config?.defaultFields ?? {}) as LockedFieldsState;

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
    [configState, config],
  );

  const handleMakeVariable = useCallback(
    (blockId: string, customInfo?: { name?: string; label?: string; sectionTitle?: string }) => {
      const currentStructure: TemplateStructure =
        configState?.structure ??
        config?.structure ?? { variables: [], loops: [] };
      const currentLocked: LockedFieldsState =
        (configState?.lockedFields ?? config?.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults: LockedFieldsState =
        (configState?.defaultFields ?? config?.defaultFields ?? {}) as LockedFieldsState;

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
    [configState, config],
  );

  const handleMapLoop = useCallback((item: TemplateNeedsReviewItem) => {
    setMapDialogItem(item);
    setIsMapDialogOpen(true);
  }, []);

  const handleConfirmMap = useCallback(
    (loop: TemplateLoop) => {
      const currentStructure: TemplateStructure =
        configState?.structure ??
        config?.structure ?? { variables: [], loops: [] };
      const currentLocked: LockedFieldsState =
        (configState?.lockedFields ?? config?.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults: LockedFieldsState =
        (configState?.defaultFields ?? config?.defaultFields ?? {}) as LockedFieldsState;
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
    [configState, config],
  );

  const handleSpotClassify = useCallback(
    async (item: TemplateNeedsReviewItem) => {
      if (!item.blockId) return;
      setSpotClassifyingBlockId(item.blockId);
      try {
        const res = await spotClassifyBlockAction({
          templateId: template.id,
          blockId: item.blockId,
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
    [template.id, handleKeepStatic, handleMakeVariable, handleConfirmMap],
  );

  const handleReclassifyVariableToLoop = useCallback(
    (v: TemplateStructure["variables"][number]) => {
      const targetTableId =
        (v.source as { regionTables?: string[] } | undefined)?.regionTables?.[0] ||
        ((v.source as { blockId?: string } | undefined)?.blockId?.startsWith("tbl_")
          ? (v.source as { blockId?: string } | undefined)?.blockId
          : undefined);

      const semantic =
        reanalyzedConfig?.semanticStructure ||
        config?.semanticStructure ||
        loadedConfig?.semanticStructure;

      const tableSec =
        targetTableId && semantic?.sections
          ? semantic.sections.find((s) => s.blockId === targetTableId && s.type === "table")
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
    [reanalyzedConfig, config, loadedConfig],
  );

  const handleReclassifyVariableToStatic = useCallback(
    (variableName: string) => {
      const currentStructure =
        configState?.structure ?? config?.structure ?? { variables: [], loops: [] };
      const currentLocked =
        (configState?.lockedFields ?? config?.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults =
        (configState?.defaultFields ?? config?.defaultFields ?? {}) as LockedFieldsState;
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
    [configState, config],
  );

  const handleReclassifyVariableToRemove = useCallback(
    (variableName: string) => {
      const currentStructure =
        configState?.structure ?? config?.structure ?? { variables: [], loops: [] };
      const currentLocked =
        (configState?.lockedFields ?? config?.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults =
        (configState?.defaultFields ?? config?.defaultFields ?? {}) as LockedFieldsState;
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
    [configState, config],
  );

  const handleSpotClassifyVariable = useCallback(
    async (variable: TemplateStructure["variables"][number]) => {
      const blockId = (variable.source as { blockId?: string })?.blockId || variable.name;
      setSpotClassifyingBlockId(blockId);
      try {
        const res = await spotClassifyBlockAction({
          templateId: template.id,
          blockId,
        });
        if (res.success && res.data) {
          const { mode, label, name, sectionTitle, fields, reason, templateRowIndex: resTemplateRowIndex } = res.data;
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
    [template.id, handleReclassifyVariableToStatic, handleReclassifyVariableToLoop],
  );

  const handleReclassifyLoopToField = useCallback(
    (loop: TemplateStructure["loops"][number]) => {
      const currentStructure =
        configState?.structure ?? config?.structure ?? { variables: [], loops: [] };
      const currentLocked =
        (configState?.lockedFields ?? config?.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults =
        (configState?.defaultFields ?? config?.defaultFields ?? {}) as LockedFieldsState;
      const tableBlockId = (loop.source as { tableBlockId?: string })?.tableBlockId;
      const originalVar = (config?.structure?.variables ?? []).find((v) => v.name === loop.name);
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
    [configState, config],
  );

  const handleReclassifyLoopToStatic = useCallback(
    (loop: TemplateStructure["loops"][number]) => {
      const currentStructure =
        configState?.structure ?? config?.structure ?? { variables: [], loops: [] };
      const currentLocked =
        (configState?.lockedFields ?? config?.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults =
        (configState?.defaultFields ?? config?.defaultFields ?? {}) as LockedFieldsState;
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
    [configState, config],
  );

  const handleReclassifyLoopToRemove = useCallback(
    (loop: TemplateStructure["loops"][number]) => {
      const currentStructure =
        configState?.structure ?? config?.structure ?? { variables: [], loops: [] };
      const currentLocked =
        (configState?.lockedFields ?? config?.lockedFields ?? {}) as LockedFieldsState;
      const currentDefaults =
        (configState?.defaultFields ?? config?.defaultFields ?? {}) as LockedFieldsState;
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
    [configState, config],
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
          templateId: template.id,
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
    [template.id, handleReclassifyLoopToStatic, handleReclassifyLoopToField],
  );

  useActionFeedback({
    state,
    successMessage: "Template configuration saved!",
    errorMessage: "Failed to save configuration!",
    onSuccess: () => {
      onSaved?.();
      onOpenChange(false);
    },
  });

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className={cn(
          "flex flex-col h-full p-0 gap-0 transition-all duration-300",
          isFullscreen
            ? "w-screen! max-w-full! sm:max-w-full! h-screen! inset-0 rounded-none border-none"
            : isPreviewOpen
            ? "w-full! sm:max-w-[95vw]! xl:max-w-[92vw]!"
            : "w-full! sm:max-w-5xl!",
        )}
      >
        <form
          action={action}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <SheetHeader className="text-left p-6 pb-4 border-b shrink-0 flex flex-row items-center justify-between gap-4 pr-12">
            <div className="flex flex-col gap-1 min-w-0 flex-1">
              <SheetTitle>Configure Structure</SheetTitle>
              <SheetDescription>
                Manage fields for{" "}
                <span className="font-medium text-foreground">
                  {template.name}
                </span>
                . Locked fields require system values instead of user input.
              </SheetDescription>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleReanalyze}
                disabled={loading}
                className="gap-2 shrink-0 border-primary/20 hover:bg-primary/5 text-xs h-8"
              >
                {isReanalyzing ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin text-primary" />
                    <span>Re-analyzing...</span>
                  </>
                ) : (
                  <span>Re-analyze with AI</span>
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setIsFullscreen((prev) => !prev)}
                className="size-8 text-muted-foreground hover:text-foreground cursor-pointer"
                title={isFullscreen ? "Exit full screen" : "Full screen"}
                aria-label={isFullscreen ? "Exit full screen" : "Full screen"}
              >
                {isFullscreen ? (
                  <Minimize2 className="size-4" />
                ) : (
                  <Maximize2 className="size-4" />
                )}
              </Button>
            </div>
          </SheetHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-6">
            {loading ? (
              <TemplateSheetLoadingState
                variant={isAiAnalyzingInitial || isReanalyzing ? "ai" : "fetch"}
              />
            ) : config ? (
              <>
                {isReanalyzing ? (
                  <ProcessingStepProgress
                    variant="banner"
                    title="Re-analyzing Template Structure"
                    subtitle="Detecting sections, repeatable table loops, and AI semantic field classifications..."
                    steps={[
                      { label: "Inspecting document paragraphs & tables" },
                      { label: "Running semantic AI classifier" },
                      { label: "Reconciling variables & locked fields" },
                    ]}
                    stepIntervals={[2000, 3500, 5000]}
                    className="shrink-0"
                  />
                ) : null}
                {diffSummary ? (
                  <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 px-3 py-3 shrink-0 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-sky-700 dark:text-sky-300">
                        Re-analysis diff · retained {diffSummary.matched.length} · added {diffSummary.added.length} · removed {diffSummary.removed.length}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={() => {
                          setDiffSummary(null);
                          setPreviousLockedSnapshot(null);
                        }}
                      >
                        Dismiss
                      </Button>
                    </div>
                    {(diffSummary.added.length > 0 || diffSummary.removed.length > 0) && (
                      <div className="flex flex-wrap gap-1.5 text-xs">
                        {diffSummary.added.length > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <span className="font-semibold text-emerald-600">Added:</span>
                            {diffSummary.added.map((a) => (
                              <Badge key={`added-${a.kind}-${a.name}`} variant="outline" className="h-5 px-1.5 text-[11px] border-emerald-500/30 text-emerald-700 bg-emerald-500/10">
                                {a.name}
                              </Badge>
                            ))}
                          </span>
                        )}
                        {diffSummary.removed.length > 0 && (
                          <span className="inline-flex items-center gap-1 flex-wrap">
                            <span className="font-semibold text-destructive">Removed:</span>
                            {diffSummary.removed.map((r) => (
                              <Badge key={`removed-${r.kind}-${r.name}`} variant="outline" className="h-5 px-1.5 text-[11px] border-destructive/30 text-destructive bg-destructive/10">
                                {r.name}
                              </Badge>
                            ))}
                          </span>
                        )}
                      </div>
                    )}
                    {diffSummary.matched.length > 0 && previousLockedSnapshot && (
                      <div className="flex flex-col gap-1 max-h-32 overflow-y-auto">
                        {diffSummary.matched
                          .filter((m) => {
                            const prev = (previousLockedSnapshot as Record<string, unknown>)[m.prevName];
                            const curLocked = (config?.lockedFields as Record<string, unknown> | undefined)?.[m.nextName];
                            const hasPrev = prev !== undefined && prev !== "" && !(Array.isArray(prev) && prev.length === 0);
                            if (!hasPrev) return false;
                            // show when value carried over or differs
                            const prevStr = typeof prev === "string" ? prev : JSON.stringify(prev).slice(0, 120);
                            const curStr = typeof curLocked === "string" ? curLocked : curLocked !== undefined ? JSON.stringify(curLocked).slice(0, 120) : "";
                            return prevStr !== curStr || true;
                          })
                          .slice(0, 20)
                          .map((m) => {
                            const prevVal = (previousLockedSnapshot as Record<string, unknown>)[m.prevName];
                            const curVal = (config?.lockedFields as Record<string, unknown> | undefined)?.[m.nextName];
                            const prevSnippet = typeof prevVal === "string" ? prevVal.slice(0, 80) : Array.isArray(prevVal) ? `${prevVal.length} rows` : String(prevVal ?? "").slice(0, 80);
                            const curSnippet = typeof curVal === "string" ? curVal.slice(0, 80) : Array.isArray(curVal) ? `${curVal.length} rows` : String(curVal ?? "").slice(0, 80);
                            const isKept = (() => {
                              const effective = (configState?.lockedFields ?? config?.lockedFields ?? {}) as Record<string, unknown>;
                              const v = effective[m.nextName];
                              return v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0);
                            })();
                            return (
                              <div key={`retained-${m.prevName}-${m.nextName}`} className="flex items-center gap-2 text-[11px] text-muted-foreground">
                                <Badge variant="outline" className="h-4 px-1 text-[10px] shrink-0">{m.kind}</Badge>
                                <span className="font-medium text-foreground truncate">{m.prevName} → {m.nextName}</span>
                                <span className="truncate hidden sm:inline">prev: “{prevSnippet}”</span>
                                <span className="truncate hidden sm:inline">now: “{curSnippet}”</span>
                                <span className={cn("ml-auto text-[10px] shrink-0", isKept ? "text-emerald-600" : "text-muted-foreground")}>{isKept ? "kept" : "discardable"}</span>
                              </div>
                            );
                          })}
                        <span className="text-[11px] text-muted-foreground">Locked values for retained fields were kept by default (clear the field to discard).</span>
                      </div>
                    )}
                  </div>
                ) : null}
                <div className="flex min-h-0 flex-1 flex-col lg:flex-row gap-5 overflow-hidden">
                  {/* Left Column: Structure Configuration Panel */}
                  <div
                    className={cn(
                      "flex min-h-0 flex-col overflow-hidden transition-all duration-300",
                      isPreviewOpen ? "lg:w-1/2 flex-1" : "w-full flex-1",
                    )}
                  >
                    <TemplateFontProvider templateId={template.id}>
                      <StructureConfigPanel
                        key={configVersion}
                        structure={effectiveStructure}
                        structureOverrides={{
                          variables: effectiveStructure.variables ?? [],
                          removeBlocks: [...removedBlocks],
                          loops: effectiveStructure.loops ?? [],
                        }}
                        lockedFields={(configState?.lockedFields ?? config.lockedFields) as LockedFieldsState}
                        defaultFields={(configState?.defaultFields ?? config.defaultFields) as LockedFieldsState}
                        previousLockedFields={previousLockedSnapshot ?? undefined}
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
                        className="flex-1 min-h-0"
                      />
                    </TemplateFontProvider>
                    {config.classification ? (
                      <input
                        type="hidden"
                        name="classification"
                        value={JSON.stringify(config.classification)}
                      />
                    ) : null}
                    {!isPreviewOpen ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setIsPreviewOpen(true)}
                        className="mt-3 w-full shrink-0 gap-2 cursor-pointer"
                      >
                        <Eye className="size-4" />
                        <span>Show Preview</span>
                      </Button>
                    ) : null}
                  </div>

                  {/* Right Column: Side-by-Side Interactive Live Preview */}
                  {isPreviewOpen ? (
                    <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:w-1/2 rounded-xl border border-border/80 bg-card/40 shadow-xs">
                      <TemplatePreviewPane
                        templateId={template.id}
                        updatedAt={
                          template.updatedAt
                            ? `${template.updatedAt}::${configVersion}`
                            : String(configVersion)
                        }
                        structure={
                          configState?.structure ?? config?.structure ?? { variables: [], loops: [] }
                        }
                        lockedFields={
                          (configState?.lockedFields ?? config?.lockedFields ?? {}) as LockedFieldsState
                        }
                        defaultFields={configState?.defaultFields ?? config?.defaultFields ?? {}}
                        visible={true}
                        onVisibleChange={setIsPreviewOpen}
                        className="flex-1 min-h-0 border-0 rounded-none bg-transparent"
                      />
                    </div>
                  ) : null}
                </div>
              </>
            ) : (
              <TemplateSheetEmptyState
                title="No structure found"
                description="This template has not been configured with editable structure yet."
              />
            )}
          </div>

          <SheetFooter className="m-0! shrink-0 border-t bg-muted/50 p-4 flex sm:flex-row sm:justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <FormSubmitButton
              idleText="Save Configuration"
              pendingText="Saving..."
              disabled={loading || !config}
            />
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
      <MapTableLoopDialog
        open={isMapDialogOpen}
        onOpenChange={setIsMapDialogOpen}
        item={mapDialogItem}
        onCreateLoop={handleConfirmMap}
      />
    </>
  );
}
