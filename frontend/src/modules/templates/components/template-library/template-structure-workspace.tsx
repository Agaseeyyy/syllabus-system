"use client";

import { useActionState, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Eye,
  EyeOff,
  Bot,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Sheet, SheetContent, SheetTitle } from "@/shared/components/ui/sheet";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { FormSubmitButton } from "@/shared/components/forms/form-submit-button";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { cn } from "@/shared/utils/utils";
import { LayoutFixBanner } from "./layout-fix-banner";
import { TemplatePreviewPane } from "./template-preview-pane";
import { ProcessingStepProgress } from "@/shared/components/feedback/processing-step-progress";
import { TemplateFontProvider } from "@/modules/syllabus/components/editor/template-font-context";
import { ActiveEditorProvider } from "@/shared/components/forms/active-editor-context";
import { TemplateStructureSidebar } from "./template-structure-sidebar";
import { TemplateStructureCanvas } from "./template-structure-canvas";
import { buildTemplateDocumentSections } from "@/modules/templates/utils/template-document-sections";
import { useStructureConfigPanel } from "@/modules/templates/hooks/use-structure-config-panel";
import { analyzeTemplateById } from "@/modules/templates/actions/analyze-template-by-id.action";
import { spotClassifyBlockAction } from "@/modules/templates/actions/spot-classify-block.action";
import { getTemplateStructureAction } from "@/modules/templates/actions/get-template-structure.action";
import { configureStructure } from "@/modules/templates/actions/configure-structure.action";
import { classificationToStructureWithDefaults } from "@/modules/templates/utils/classification/template-classification";
import type {
  TemplateClassification,
  TemplateSemanticStructure,
  LockedFieldsState,
} from "@/modules/templates/types/template-classification";
import { compareStructures, type StructureDiff } from "@/modules/templates/utils/structure-diff";
import type {
  TemplateConfiguration,
  TemplateStructure,
} from "@/modules/templates/types/template-structure";
import {
  TemplateSheetEmptyState,
  TemplateSheetLoadingState,
} from "./template-sheet-state";
import { useTemplateConfiguration } from "@/modules/templates/hooks/use-template-configuration";
import type { TemplateConfigurationInitial } from "@/modules/templates/data/get-template-configuration";
import type { Template } from "@/modules/templates/types/template";

type TemplateStructureWorkspaceProps = {
  template: Template;
  initialConfiguration?: TemplateConfigurationInitial | null;
  initialSectionId?: string;
  backHref?: string;
};

type LoadedTemplateConfiguration = TemplateConfiguration & {
  defaultFields: LockedFieldsState;
  classification: TemplateClassification | null;
  semanticStructure?: TemplateSemanticStructure | null;
};

export function TemplateStructureWorkspace({
  template,
  initialConfiguration,
  initialSectionId,
  backHref = "/dean-staff/template-library",
}: TemplateStructureWorkspaceProps) {
  const configureStructureActionWithId = configureStructure.bind(
    null,
    template.id,
  );
  const [state, action, isPending] = useActionState(
    configureStructureActionWithId,
    undefined,
  );

  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  // Docked panels only fit on large screens; below lg (1024px) the structure
  // sidebar opens as an overlay Sheet, and below 2xl (1536px) the document
  // preview does — a usable sidebar + editor + preview three-pane needs that
  // much width. Sheets must not render before the breakpoint is known: an
  // open Radix dialog during hydration breaks the tree.
  const [isSidebarDocked, setIsSidebarDocked] = useState(false);
  const [isPreviewDocked, setIsPreviewDocked] = useState(false);
  const [panelsMounted, setPanelsMounted] = useState(false);
  useEffect(() => {
    const lg = window.matchMedia("(min-width: 1024px)");
    const xxl = window.matchMedia("(min-width: 1536px)");
    const onChange = () => {
      setIsSidebarDocked(lg.matches);
      setIsPreviewDocked(xxl.matches);
      setIsSidebarOpen(lg.matches);
      setPanelsMounted(true);
    };
    onChange();
    lg.addEventListener("change", onChange);
    xxl.addEventListener("change", onChange);
    return () => {
      lg.removeEventListener("change", onChange);
      xxl.removeEventListener("change", onChange);
    };
  }, []);
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [isAiAnalyzingInitial, setIsAiAnalyzingInitial] = useState(false);
  const [reanalyzedConfig, setReanalyzedConfig] =
    useState<LoadedTemplateConfiguration | null>(null);
  const [configVersion, setConfigVersion] = useState(() => Date.now());
  const [diffSummary, setDiffSummary] = useState<StructureDiff | null>(null);
  const [previousLockedSnapshot, setPreviousLockedSnapshot] =
    useState<LockedFieldsState | null>(null);
  const [spotClassifyingBlockId, setSpotClassifyingBlockId] =
    useState<string | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string>(initialSectionId ?? "");

  const hasInitialStructure = Boolean(
    (initialConfiguration?.structure?.variables?.length ?? 0) > 0 ||
      (initialConfiguration?.structure?.loops?.length ?? 0) > 0,
  );
  const savedStructure = useMemo(
    () =>
      hasInitialStructure ? initialConfiguration?.structure ?? null : null,
    [hasInitialStructure, initialConfiguration?.structure],
  );

  const loadConfiguration = useCallback(async (templateId: string) => {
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
        semanticStructure: (analyzeResult.semanticStructure ??
          null) as TemplateSemanticStructure | null,
      };
    } finally {
      setIsAiAnalyzingInitial(false);
    }
  }, []);

  const { data: loadedConfig, loading: fetchingConfig } =
    useTemplateConfiguration<LoadedTemplateConfiguration>({
      open: !hasInitialStructure,
      templateId: template.id,
      load: loadConfiguration,
    });

  const baseConfig = useMemo<LoadedTemplateConfiguration | null>(() => {
    if (hasInitialStructure && initialConfiguration) {
      return {
        structure: savedStructure ?? { variables: [], loops: [] },
        lockedFields: (initialConfiguration.lockedFields ??
          {}) as LockedFieldsState,
        defaultFields: (initialConfiguration.lockedFields ??
          {}) as LockedFieldsState,
        classification: null,
      };
    }
    return loadedConfig;
  }, [hasInitialStructure, initialConfiguration, savedStructure, loadedConfig]);

  const rawConfig = reanalyzedConfig ?? baseConfig;
  const loading = (!hasInitialStructure && fetchingConfig) || isReanalyzing;

  // Local interactive state hook
  const {
    structure,
    lockedFields,
    defaultFields,
    handleFieldValueChange,
    toggleVariableLock,
    toggleLoopFieldLock,
    handleLoopItemValueChange,
    addLoopItem,
    removeLoopItem,
    toggleVariableAiEnabled,
    updateVariableAiPromptHint,
    toggleLoopAiEnabled,
    updateLoopAiPromptHint,
    removeVariable,
    removeLoop,
    reclassifyVariableToLoop,
    reclassifyLoopToVariable,
    reclassifyVariableToStatic,
    reclassifyLoopToStatic,
  } = useStructureConfigPanel({
    initialStructure: rawConfig?.structure ?? { variables: [], loops: [] },
    initialLockedFields: (rawConfig?.lockedFields ?? {}) as LockedFieldsState,
    initialDefaultFields: (rawConfig?.defaultFields ?? {}) as LockedFieldsState,
  });

  const sections = useMemo(() => {
    return buildTemplateDocumentSections(structure, lockedFields);
  }, [structure, lockedFields]);

  // Set default active section
  useEffect(() => {
    if (sections.length > 0) {
      setActiveSectionId((current) => {
        // 1. If currently active section is still valid, retain it
        if (current && sections.some((s) => s.id === current)) {
          return current;
        }
        // 2. If initialSectionId from URL/server is valid, use it for initial load
        if (initialSectionId && sections.some((s) => s.id === initialSectionId)) {
          return initialSectionId;
        }
        // 3. Fallback to the first section
        return sections[0].id;
      });
    }
  }, [sections, initialSectionId]);

  const handleSelectSection = useCallback((sectionId: string) => {
    setActiveSectionId(sectionId);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("section", sectionId);
      window.history.replaceState(null, "", url.toString());
    }
  }, []);

  const activeSection = useMemo(() => {
    return (
      sections.find((s) => s.id === activeSectionId) ??
      sections[0] ??
      null
    );
  }, [sections, activeSectionId]);

  const handleReanalyze = async () => {
    setIsReanalyzing(true);
    setDiffSummary(null);
    try {
      const analyzeResult = await analyzeTemplateById(template.id);
      if (analyzeResult.success && analyzeResult.classification) {
        const newConfig = classificationToStructureWithDefaults(
          analyzeResult.classification as TemplateClassification,
          (analyzeResult.semanticStructure ?? null) as TemplateSemanticStructure | null,
        );

        const prevStructure = structure ?? null;
        const prevLocked = lockedFields;
        if (prevStructure) {
          const diff = compareStructures(prevStructure, newConfig.structure);
          setDiffSummary(diff);
          setPreviousLockedSnapshot(prevLocked);

          const prevVarsByName = new Map(
            (prevStructure.variables ?? []).map((v) => [v.name, v] as const),
          );
          const prevLoopsByName = new Map(
            (prevStructure.loops ?? []).map((l) => [l.name, l] as const),
          );

          const nextVars = (newConfig.structure.variables ?? []).map((v) => {
            const match = diff.matched.find(
              (m) => m.kind === "variable" && m.nextName === v.name,
            );
            if (match) {
              const prevV = prevVarsByName.get(match.prevName);
              if (prevV?.locked) return { ...v, locked: true };
            }
            return v;
          });
          const nextLoops = (newConfig.structure.loops ?? []).map((loop) => {
            const match = diff.matched.find(
              (m) => m.kind === "loop" && m.nextName === loop.name,
            );
            if (!match) return loop;
            const prevL = prevLoopsByName.get(match.prevName);
            if (!prevL) return loop;
            const prevFieldsByName = new Map(
              (prevL.fields ?? []).map((f) => [f.name, f] as const),
            );
            const nextFields = (loop.fields ?? []).map((f) => {
              const pf = prevFieldsByName.get(f.name);
              if (pf?.locked) return { ...f, locked: true };
              return f;
            });
            return { ...loop, fields: nextFields };
          });

          newConfig.structure = {
            ...newConfig.structure,
            variables: nextVars,
            loops: nextLoops,
          };
        }

        setReanalyzedConfig({
          ...newConfig,
          classification: analyzeResult.classification as TemplateClassification,
          semanticStructure: (analyzeResult.semanticStructure ??
            null) as TemplateSemanticStructure | null,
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

  const handleSpotClassifyVariable = useCallback(
    async (variableName: string) => {
      const variable = (structure.variables ?? []).find((v) => v.name === variableName);
      if (!variable) return;
      const blockId = (variable.source as { blockId?: string })?.blockId || variable.name;
      setSpotClassifyingBlockId(blockId);
      try {
        const res = await spotClassifyBlockAction({
          templateId: template.id,
          blockId,
        });
        if (res.success && res.data) {
          const { mode, reason } = res.data;
          if (mode === "static") {
            reclassifyVariableToStatic(variableName);
            toast.info(`AI detected as Static Boilerplate: ${reason}`);
          } else if (mode === "variable") {
            toast.info(`AI confirmed as Document Field: ${reason}`);
          } else if (mode === "loop") {
            reclassifyVariableToLoop(variableName);
            toast.info(`AI suggests Dynamic Table: ${reason}`);
          }
        } else {
          toast.error(res.errors?.api?.[0] || "Failed to analyze field with AI");
        }
      } catch (err) {
        console.error("Spot classify variable error:", err);
        toast.error("An error occurred while analyzing field with AI");
      } finally {
        setSpotClassifyingBlockId(null);
      }
    },
    [structure.variables, template.id, reclassifyVariableToStatic, reclassifyVariableToLoop],
  );

  const handleSpotClassifyLoop = useCallback(
    async (loopName: string) => {
      const loop = (structure.loops ?? []).find((l) => l.name === loopName);
      if (!loop) return;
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
            reclassifyLoopToStatic(loopName);
            toast.info(`AI detected as Static Table: ${reason}`);
          } else if (mode === "variable") {
            reclassifyLoopToVariable(loopName);
            toast.info(`AI detected as Document Field: ${reason}`);
          } else if (mode === "loop") {
            toast.info(`AI confirmed as Dynamic Table: ${reason}`);
          }
        } else {
          toast.error(res.errors?.api?.[0] || "Failed to analyze table with AI");
        }
      } catch (err) {
        console.error("Spot classify loop error:", err);
        toast.error("An error occurred while analyzing table with AI");
      } finally {
        setSpotClassifyingBlockId(null);
      }
    },
    [structure.loops, template.id, reclassifyLoopToStatic, reclassifyLoopToVariable],
  );

  useActionFeedback({
    state,
    successMessage: "Template configuration saved successfully!",
    errorMessage: "Failed to save configuration!",
  });

  // Global Ctrl+S / Cmd+S Keyboard Shortcut to Save
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        const formEl = document.getElementById("save-template-form") as HTMLFormElement | null;
        if (formEl && !isPending && !loading && rawConfig) {
          formEl.requestSubmit();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPending, loading, rawConfig]);

  return (
    <ActiveEditorProvider>
      <TooltipProvider>
        <div className="flex h-svh w-full flex-col overflow-hidden bg-background">
          {/* Top Master Header Bar */}
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-border bg-background px-3 sm:px-4">
            {/* Left: Navigation & Document Path */}
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setIsSidebarOpen((prev) => !prev)}
                className="-ml-1 size-8 shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
                title={isSidebarOpen ? "Collapse Outline" : "Expand Outline"}
                aria-label={isSidebarOpen ? "Collapse Outline" : "Expand Outline"}
              >
                {isSidebarOpen ? (
                  <PanelLeftClose className="size-4" />
                ) : (
                  <PanelLeftOpen className="size-4" />
                )}
              </Button>

              <Badge
                variant="outline"
                className="hidden shrink-0 border-border font-mono text-xs font-bold text-muted-foreground sm:inline-flex"
              >
                TEMPLATE
              </Badge>

              <div className="flex min-w-0 items-center gap-1.5 text-sm">
                <Link
                  href={backHref}
                  className="truncate font-semibold text-foreground transition-colors hover:text-muted-foreground"
                >
                  Template Library
                </Link>
                <span className="shrink-0 text-muted-foreground">/</span>
                <span className="truncate font-medium text-foreground max-w-[200px] md:max-w-md">
                  {template.name}
                </span>
              </div>

              <Badge
                variant="outline"
                className={cn(
                  "hidden md:inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold capitalize",
                  template.status === "active"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {template.status}
              </Badge>
            </div>

            {/* Right: Actions & Primary Save CTA */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {/* Re-analyze with AI Tooltip Button */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={handleReanalyze}
                    disabled={loading}
                    aria-label="Re-analyze with AI"
                    className="size-8 cursor-pointer"
                  >
                    {isReanalyzing ? (
                      <Spinner className="size-4" />
                    ) : (
                      <Bot className="size-4 text-muted-foreground hover:text-foreground" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent sideOffset={8}>
                  {isReanalyzing ? "Re-analyzing…" : "Re-analyze with AI"}
                </TooltipContent>
              </Tooltip>

              {/* Split Document Preview Tooltip Button */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setIsPreviewOpen((prev) => !prev)}
                    aria-label={isPreviewOpen ? "Hide Preview" : "Split Preview"}
                    className={cn("size-8 cursor-pointer", isPreviewOpen && "bg-muted text-foreground")}
                  >
                    {isPreviewOpen ? (
                      <Eye className="size-4" />
                    ) : (
                      <EyeOff className="size-4 text-muted-foreground" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent sideOffset={8}>
                  {isPreviewOpen ? "Hide Document Preview" : "Show Split Preview"}
                </TooltipContent>
              </Tooltip>

              {/* Save Configuration Form Action */}
              <form id="save-template-form" action={action}>
                <input
                  type="hidden"
                  name="structure"
                  value={JSON.stringify(structure)}
                />
                <input
                  type="hidden"
                  name="lockedFields"
                  value={JSON.stringify(lockedFields)}
                />
                <input
                  type="hidden"
                  name="defaultFields"
                  value={JSON.stringify(defaultFields)}
                />
                <FormSubmitButton
                  idleText="Save Configuration"
                  pendingText="Saving..."
                  disabled={loading || !rawConfig}
                  className="h-8 px-3 text-xs font-semibold"
                />
              </form>
            </div>
          </header>

          <div className="px-4 pt-2 empty:hidden">
            <LayoutFixBanner templateId={template.id} />
          </div>

          {/* Main Studio Workspace Layout */}
          <main className="flex min-h-0 flex-1 overflow-hidden bg-background">
            {loading ? (
              <div className="flex-1 flex items-center justify-center p-12">
                <TemplateSheetLoadingState
                  variant={isAiAnalyzingInitial || isReanalyzing ? "ai" : "fetch"}
                />
              </div>
            ) : rawConfig ? (
              <div className="flex min-h-0 flex-1 overflow-hidden">
                {/* 1. Left Document Outline Sidebar */}
                {isSidebarOpen && isSidebarDocked && (
                  <TemplateStructureSidebar
                    sections={sections}
                    activeSectionId={activeSection?.id ?? ""}
                    onSelectSection={handleSelectSection}
                  />
                )}

                {!isSidebarDocked && panelsMounted && (
                  <Sheet open={isSidebarOpen} onOpenChange={setIsSidebarOpen}>
                    <SheetContent side="left" className="gap-0 p-0 data-[side=left]:w-72">
                      <SheetTitle className="sr-only">Document Sections</SheetTitle>
                      <TemplateStructureSidebar
                        className="h-full [&>div:first-child]:pr-12"
                        sections={sections}
                        activeSectionId={activeSection?.id ?? ""}
                        onSelectSection={(id) => {
                          handleSelectSection(id);
                          setIsSidebarOpen(false);
                        }}
                      />
                    </SheetContent>
                  </Sheet>
                )}

                {/* 2. Center Document Paper Canvas */}
                <div
                  className={cn(
                    "flex min-h-0 flex-col overflow-hidden transition-all duration-300",
                    isPreviewOpen && isPreviewDocked ? "lg:w-1/2 flex-1" : "w-full flex-1",
                  )}
                >
                  {isReanalyzing && (
                    <div className="p-4 border-b bg-card">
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
                      />
                    </div>
                  )}

                  {diffSummary && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-sky-500/10 dark:bg-sky-500/15 border-sky-500/30 px-4 py-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2 text-sky-950 dark:text-sky-200">
                        <span className="font-semibold">Re-analysis Diff:</span>
                        <span>
                          {diffSummary.matched.length} retained · {diffSummary.added.length} added · {diffSummary.removed.length} removed
                        </span>
                        {diffSummary.added.length > 0 && (
                          <span className="flex items-center gap-1">
                            <span className="font-medium text-emerald-700 dark:text-emerald-400">Added:</span>
                            {diffSummary.added.map((a) => (
                              <Badge
                                key={`added-${a.kind}-${a.name}`}
                                variant="outline"
                                className="h-5 px-1.5 text-xs border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10"
                              >
                                {a.name}
                              </Badge>
                            ))}
                          </span>
                        )}
                        {diffSummary.removed.length > 0 && (
                          <span className="flex items-center gap-1">
                            <span className="font-medium text-destructive">Removed:</span>
                            {diffSummary.removed.map((r) => (
                              <Badge
                                key={`removed-${r.kind}-${r.name}`}
                                variant="outline"
                                className="h-5 px-1.5 text-xs border-destructive/40 text-destructive bg-destructive/10"
                              >
                                {r.name}
                              </Badge>
                            ))}
                          </span>
                        )}
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-xs text-sky-950 dark:text-sky-200 hover:bg-sky-500/20 cursor-pointer"
                        onClick={() => setDiffSummary(null)}
                      >
                        Dismiss
                      </Button>
                    </div>
                  )}

                  <TemplateFontProvider templateId={template.id}>
                    <TemplateStructureCanvas
                      section={activeSection}
                      lockedFields={lockedFields}
                      previousLockedFields={previousLockedSnapshot ?? undefined}
                      onVariableValueChange={handleFieldValueChange}
                      onToggleVariableLock={toggleVariableLock}
                      onToggleVariableAiEnabled={toggleVariableAiEnabled}
                      onVariableAiPromptHintChange={updateVariableAiPromptHint}
                      onToggleLoopFieldLock={toggleLoopFieldLock}
                      onToggleLoopAiEnabled={toggleLoopAiEnabled}
                      onLoopAiPromptHintChange={updateLoopAiPromptHint}
                      onLoopItemValueChange={handleLoopItemValueChange}
                      onAddItem={addLoopItem}
                      onRemoveItem={removeLoopItem}
                      onRemoveVariable={removeVariable}
                      onRemoveLoop={removeLoop}
                      onReclassifyVariableToLoop={reclassifyVariableToLoop}
                      onReclassifyLoopToVariable={reclassifyLoopToVariable}
                      onReclassifyVariableToStatic={reclassifyVariableToStatic}
                      onReclassifyLoopToStatic={reclassifyLoopToStatic}
                      onSpotClassifyVariable={handleSpotClassifyVariable}
                      onSpotClassifyLoop={handleSpotClassifyLoop}
                      spotClassifyingBlockId={spotClassifyingBlockId}
                    />
                  </TemplateFontProvider>
                </div>

                {/* 3. Right Interactive Live Document Preview Pane */}
                {isPreviewOpen && isPreviewDocked && (
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:w-1/2 border-l bg-muted/10">
                    <TemplatePreviewPane
                      templateId={template.id}
                      updatedAt={
                        template.updatedAt
                          ? `${template.updatedAt}::${configVersion}`
                          : String(configVersion)
                      }
                      structure={structure}
                      lockedFields={lockedFields}
                      defaultFields={defaultFields}
                      visible={true}
                      onVisibleChange={setIsPreviewOpen}
                      className="flex-1 min-h-0 border-0 rounded-none bg-transparent"
                    />
                  </div>
                )}

                {!isPreviewDocked && panelsMounted && (
                  <Sheet open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
                    <SheetContent
                      side="right"
                      showCloseButton={false}
                      className="w-full gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
                    >
                      <SheetTitle className="sr-only">Document Preview</SheetTitle>
                      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                        <TemplatePreviewPane
                          templateId={template.id}
                          updatedAt={
                            template.updatedAt
                              ? `${template.updatedAt}::${configVersion}`
                              : String(configVersion)
                          }
                          structure={structure}
                          lockedFields={lockedFields}
                          defaultFields={defaultFields}
                          visible={true}
                          onVisibleChange={setIsPreviewOpen}
                          className="flex-1 min-h-0 border-0 rounded-none bg-transparent"
                        />
                      </div>
                    </SheetContent>
                  </Sheet>
                )}
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center p-12">
                <TemplateSheetEmptyState
                  title="No structure found"
                  description="This template has not been configured with editable structure yet."
                />
              </div>
            )}
          </main>
        </div>
      </TooltipProvider>
    </ActiveEditorProvider>
  );
}
