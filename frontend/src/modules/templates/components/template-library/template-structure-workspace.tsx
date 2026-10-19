"use client";

import { useActionState, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Sheet, SheetContent, SheetTitle } from "@/shared/components/ui/sheet";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { cn } from "@/shared/utils/utils";
import { TemplatePreviewPane } from "./template-preview-pane";
import { ProcessingStepProgress } from "@/shared/components/feedback/processing-step-progress";
import { TemplateFontProvider } from "../template-font-provider";
import { ActiveEditorProvider } from "@/shared/components/forms/active-editor-context";
import {
  WorkspaceSidebar,
  type WorkspaceSectionItem,
} from "@/shared/components/workspace";
import { TemplateStructureCanvas } from "./template-structure-canvas";
import { TemplateStructureHeader } from "./template-structure-header";
import {
  buildTemplateDocumentSections,
  groupManagedSignatoryVariables,
} from "@/modules/templates/utils/template-document-sections";
import { useStructureConfigPanel } from "@/modules/templates/hooks/use-structure-config-panel";
import { useActiveTemplateSection } from "@/modules/templates/hooks/use-active-template-section";
import { analyzeTemplateById } from "@/modules/templates/actions/analyze-template-by-id.action";
import { getTemplateStructureAction } from "@/modules/templates/actions/get-template-structure.action";
import { configureStructure } from "@/modules/templates/actions/configure-structure.action";
import { classificationToStructureWithDefaults } from "@/modules/templates/utils/classification/template-classification";
import type {
  TemplateClassification,
  TemplateSemanticStructure,
  LockedFieldsState,
} from "@/modules/templates/types/template-classification";
import { useTemplateReanalysis, type LoadedTemplateConfiguration } from "@/modules/templates/hooks/use-template-reanalysis";
import { useSpotClassify } from "@/modules/templates/hooks/use-spot-classify";
import { StructureDiffBanner } from "./template-structure-diff-banner";
import { TemplateSheetEmptyState } from "./template-sheet-state";
import { TemplateStudioLoadingBody } from "./template-configure-loading";
import { useTemplateConfiguration } from "@/modules/templates/hooks/use-template-configuration";
import type { TemplateConfigurationInitial } from "@/modules/templates/data/get-template-configuration";
import type { Template } from "@/modules/templates/types/template";

type TemplateStructureWorkspaceProps = {
  template: Template;
  initialConfiguration?: TemplateConfigurationInitial | null;
  initialSectionId?: string;
  backHref?: string;
};

export function TemplateStructureWorkspace({
  template,
  initialConfiguration,
  initialSectionId,
  backHref = "/dean-staff/template-library",
}: TemplateStructureWorkspaceProps) {
  const router = useRouter();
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
  const autoReanalysisStarted = useRef(false);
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
  const {
    isReanalyzing,
    reanalyzedConfig,
    configVersion,
    diffSummary,
    isDiffReviewed,
    previousLockedSnapshot,
    handleReanalyze,
    markDiffReviewed,
  } = useTemplateReanalysis({ templateId: template.id });
  const [isAiAnalyzingInitial, setIsAiAnalyzingInitial] = useState(false);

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
          defaultFields: (existing.defaultFields ??
            existing.lockedFields ?? {}) as LockedFieldsState,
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
      if (template.structure?.analysisPending) {
        config.structure = { ...config.structure, analysisPending: false };
      }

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
        defaultFields: (initialConfiguration.defaultFields ??
          initialConfiguration.lockedFields ??
          {}) as LockedFieldsState,
        classification: null,
      };
    }
    return loadedConfig;
  }, [hasInitialStructure, initialConfiguration, savedStructure, loadedConfig]);

  const rawConfig = reanalyzedConfig ?? baseConfig;
  const loading = (!hasInitialStructure && fetchingConfig) || isReanalyzing;

  useEffect(() => {
    if (
      !template.structure?.analysisPending ||
      autoReanalysisStarted.current ||
      !rawConfig?.structure?.analysisPending ||
      isReanalyzing
    ) return;

    autoReanalysisStarted.current = true;
    void handleReanalyze(
      rawConfig.structure ?? null,
      (rawConfig.lockedFields ?? {}) as LockedFieldsState,
    );
  }, [
    template.structure?.analysisPending,
    rawConfig,
    isReanalyzing,
    handleReanalyze,
  ]);

  // Local interactive state hook
  const {
    structure,
    lockedFields,
    defaultFields,
    handleFieldValueChange,
    toggleVariableLock,
    setVariableChoiceCatalog,
    setGradingColumnRole,
    setSemanticRole,
    setFieldAlignment,
    setGradingRowBinding,
    setRequirementColumnRole,
    setRequirementRowBinding,
    setLoopFieldChoiceCatalog,
    toggleLoopFieldLock,
    setAllLoopFieldsLock,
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

  const sidebar = useMemo(() => {
    const totalAutoFilled = sections.reduce((acc, s) => acc + s.autoFilledCount, 0);
    const totalListChoices = sections.reduce((acc, s) => acc + s.listChoiceCount, 0);
    const items: WorkspaceSectionItem[] = sections.map((s) => ({
      id: s.id,
      title: s.title,
      variableCount: groupManagedSignatoryVariables(s.variables).length,
      loopCount: s.loops.length,
      lockedCount: s.fixedCount,
      searchText: [
        ...s.variables.flatMap((v) => [v.name, v.label ?? ""]),
        ...s.loops.flatMap((l) => [
          l.name,
          l.label ?? "",
          ...(l.fields ?? []).map((f) => f.name),
        ]),
      ].join(" "),
    }));
    const statsText = [
      totalAutoFilled > 0 && `${totalAutoFilled} auto-filled`,
      totalListChoices > 0 && `${totalListChoices} picked from a list`,
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      items,
      statsText,
    };
  }, [sections]);

  const { activeSection, handleSelectSection } = useActiveTemplateSection({
    sections,
    initialSectionId,
  });

  const {
    spotClassifyingBlockId,
    handleSpotClassifyVariable,
    handleSpotClassifyLoop,
  } = useSpotClassify({
    templateId: template.id,
    structure,
    reclassifyVariableToStatic,
    reclassifyVariableToLoop,
    reclassifyLoopToStatic,
    reclassifyLoopToVariable,
  });

  useActionFeedback({
    state,
    successMessage: "Template configuration saved successfully!",
    errorMessage: "Failed to save configuration!",
    onSuccess: () => {
      if (state?.templateId && state.templateId !== template.id) router.replace(`${backHref}/${state.templateId}/configure`);
      else router.refresh();
    },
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
          <TemplateStructureHeader
            template={template}
            backHref={backHref}
            isSidebarOpen={isSidebarOpen}
            onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
            isPreviewOpen={isPreviewOpen}
            onTogglePreview={() => setIsPreviewOpen((prev) => !prev)}
            isReanalyzing={isReanalyzing}
            loading={loading}
            hasConfig={Boolean(rawConfig)}
            structure={structure}
            lockedFields={lockedFields}
            defaultFields={defaultFields}
            onReanalyze={() => handleReanalyze(structure, lockedFields)}
            formAction={action}
            isPublicationDisabled={isPending || JSON.stringify(structure) !== JSON.stringify(rawConfig?.structure)}
            isSaveDisabled={Boolean(
              rawConfig?.structure?.analysisPending ||
              (diffSummary && !isDiffReviewed),
            )}
          />

          {/* Main Studio Workspace Layout */}
          <main className="flex min-h-0 flex-1 overflow-hidden bg-background">
            {loading ? (
              <TemplateStudioLoadingBody
                variant={isAiAnalyzingInitial || isReanalyzing ? "ai" : "fetch"}
              />
            ) : rawConfig ? (
              <div className="flex min-h-0 flex-1 overflow-hidden">
                {/* 1. Left Document Outline Sidebar */}
                {isSidebarOpen && isSidebarDocked && (
                  <WorkspaceSidebar
                    sections={sidebar.items}
                    statsText={sidebar.statsText}
                    subtitle={template.name}
                    activeSectionId={activeSection?.id ?? ""}
                    onSelectSection={handleSelectSection}
                  />
                )}

                {!isSidebarDocked && panelsMounted && (
                  <Sheet open={isSidebarOpen} onOpenChange={setIsSidebarOpen}>
                    <SheetContent side="left" className="data-[side=left]:w-72">
                      <SheetTitle className="sr-only">Document Sections</SheetTitle>
                      <WorkspaceSidebar
                        className="h-full [&>div:first-child]:pr-12"
                        sections={sidebar.items}
                        statsText={sidebar.statsText}
                        subtitle={template.name}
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
                    <StructureDiffBanner
                      diff={diffSummary}
                      reviewed={isDiffReviewed}
                      onMarkReviewed={markDiffReviewed}
                    />
                  )}

                  <TemplateFontProvider templateId={template.id}>
                    <TemplateStructureCanvas
                      section={activeSection ?? null}
                      lockedFields={lockedFields}
                      previousLockedFields={previousLockedSnapshot ?? undefined}
                      onVariableValueChange={handleFieldValueChange}
                      onToggleVariableLock={toggleVariableLock}
                      selectionLists={initialConfiguration?.selectionLists ?? []}
                      onVariableChoiceCatalogChange={setVariableChoiceCatalog}
                      onGradingColumnRoleChange={setGradingColumnRole}
        onSemanticRoleChange={setSemanticRole}
                      onFieldAlignmentChange={setFieldAlignment}
                      onGradingRowBindingChange={setGradingRowBinding}
                      onRequirementColumnRoleChange={setRequirementColumnRole}
                      onRequirementRowBindingChange={setRequirementRowBinding}
                      onLoopFieldChoiceCatalogChange={setLoopFieldChoiceCatalog}
                      onToggleVariableAiEnabled={toggleVariableAiEnabled}
                      onVariableAiPromptHintChange={updateVariableAiPromptHint}
                      onToggleLoopFieldLock={toggleLoopFieldLock}
                      onSetAllLoopFieldsLock={setAllLoopFieldsLock}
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
                      className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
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
