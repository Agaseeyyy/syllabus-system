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
import { Loader2, Maximize2, Minimize2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { StructureConfigPanel, type StructureConfigPanelState } from "./structure-config-panel";
import { TemplateFontProvider } from "@/modules/syllabus/components/editor/template-font-context";
import { TemplatePreviewPane } from "./template-preview-pane";
import { ProcessingStepProgress } from "@/shared/components/feedback/processing-step-progress";
import { analyzeTemplateById } from "@/modules/templates/actions/analyze-template-by-id.action";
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
} from "@/modules/templates/types/template-classification";
import { compareStructures, type StructureDiff } from "@/modules/templates/utils/structure-diff";
import type { TemplateConfiguration, TemplateStructure } from "@/modules/templates/types/template-structure";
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
  const [reanalyzedConfig, setReanalyzedConfig] =
    useState<LoadedTemplateConfiguration | null>(null);
  const [configVersion, setConfigVersion] = useState(() => Date.now());
  const [diffSummary, setDiffSummary] = useState<StructureDiff | null>(null);
  const [previousLockedSnapshot, setPreviousLockedSnapshot] = useState<LockedFieldsState | null>(null);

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
      setDiffSummary(null);
      setPreviousLockedSnapshot(null);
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

    // 2. Only if template has no structure saved in DB, run AI analysis
    const analyzeResult = await analyzeTemplateById(templateId);
    if (!analyzeResult.success || !analyzeResult.classification) return null;

    const config = classificationToStructureWithDefaults(
      analyzeResult.classification as TemplateClassification,
      (analyzeResult.semanticStructure ?? null) as TemplateSemanticStructure | null,
    );

    return {
      ...config,
      classification: analyzeResult.classification as TemplateClassification,
    };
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

  // Hide stale "unmapped-table" flags whose block ended up mapped (signature
  // variables attach after the flag is raised during enrichment).
  const reviewItems = useMemo(() => {
    const items = config?.classification?.needsReview ?? [];
    const mapped = new Set<string>([
      ...(effectiveStructure.variables ?? []).map(
        (v) => ((v.source as { blockId?: string } | null | undefined)?.blockId ?? "")
      ),
      ...(effectiveStructure.loops ?? []).map(
        (l) => ((l.source as { tableBlockId?: string } | null | undefined)?.tableBlockId ?? "")
      ),
    ].filter(Boolean));
    return items.filter(
      (item) => item.kind !== "unmapped-table" || !item.blockId || !mapped.has(item.blockId)
    );
  }, [config, effectiveStructure]);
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
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className={cn(
          "flex flex-col h-full p-0 gap-0 transition-all duration-300",
          isFullscreen
            ? "w-screen! max-w-full! sm:max-w-full! h-screen! inset-0 rounded-none border-none"
            : isPreviewOpen
            ? "w-full! sm:max-w-[94vw]! xl:max-w-[92vw]!"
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
              <TemplateSheetLoadingState />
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
                {reviewItems.length ? (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 shrink-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-400">
                      <TriangleAlert className="size-4 shrink-0" />
                      Review detected mapping issues
                    </div>
                    <ul className="mt-1.5 space-y-1.5 max-h-36 overflow-y-auto">
                      {reviewItems.map((item, idx) => {
                        const canRemove =
                          item.kind === "unmapped-table" && Boolean(item.blockId);
                        const isRemoved = canRemove
                          ? removedBlocks.has(item.blockId as string)
                          : false;
                        return (
                          <li
                            key={`${item.kind}-${item.blockId ?? "x"}-${idx}`}
                            className="flex items-start gap-2 text-xs text-muted-foreground"
                          >
                            <Badge
                              variant="outline"
                              className="h-4 px-1 text-[10px] uppercase tracking-wide shrink-0 mt-px"
                            >
                              {item.kind.replace(/-/g, " ")}
                            </Badge>
                            <span className="min-w-0 flex-1">{item.message}</span>
                            {canRemove ? (
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isRemoved ? (
                                  <Badge className="h-4 px-1 text-[10px] bg-destructive/15 text-destructive border-destructive/30">
                                    removed
                                  </Badge>
                                ) : null}
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className={cn(
                                    "h-6 px-2 text-[11px]",
                                    isRemoved &&
                                      "border-destructive/40 text-destructive hover:bg-destructive/10",
                                  )}
                                  onClick={() =>
                                    toggleRemovedBlock(item.blockId as string)
                                  }
                                >
                                  {isRemoved ? "Undo removal" : "Remove block"}
                                </Button>
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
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
                        structure={config.structure}
                        structureOverrides={{ removeBlocks: [...removedBlocks] }}
                        lockedFields={config.lockedFields}
                        defaultFields={config.defaultFields}
                        previousLockedFields={previousLockedSnapshot ?? undefined}
                        onStateChange={setConfigState}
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
                        onVisibleChange={setIsPreviewOpen}
                        className="mt-3 shrink-0"
                      />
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
  );
}
