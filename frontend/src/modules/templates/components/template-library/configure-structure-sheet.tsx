import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import { Button } from "@/shared/components/ui/button";
import { FormSubmitButton } from "@/shared/components/forms/form-submit-button";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { cn } from "@/shared/utils/utils";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { StructureConfigPanel, type StructureConfigPanelState } from "./structure-config-panel";
import { TemplateFontProvider } from "@/modules/syllabus/components/editor/template-font-context";
import { TemplatePreviewPane } from "./template-preview-pane";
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
import type { TemplateConfiguration } from "@/modules/templates/types/template-structure";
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
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [reanalyzedConfig, setReanalyzedConfig] =
    useState<LoadedTemplateConfiguration | null>(null);
  const [configVersion, setConfigVersion] = useState(() => Date.now());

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
    try {
      const analyzeResult = await analyzeTemplateById(template.id);
      if (analyzeResult.success && analyzeResult.classification) {
        const newConfig = classificationToStructureWithDefaults(
          analyzeResult.classification as TemplateClassification,
          (analyzeResult.semanticStructure ?? null) as TemplateSemanticStructure | null,
        );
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
      <SheetContent className="w-full! sm:max-w-5xl! flex flex-col h-full p-0 gap-0">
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
          </SheetHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-6">
            {loading ? (
              <TemplateSheetLoadingState />
            ) : config ? (
              <>
                <TemplateFontProvider templateId={template.id}>
                  <StructureConfigPanel
                    key={configVersion}
                    structure={config.structure}
                    lockedFields={config.lockedFields}
                    defaultFields={config.defaultFields}
                    onStateChange={setConfigState}
                    className={cn(isPreviewOpen ? "hidden" : "flex-1 min-h-0")}
                  />
                </TemplateFontProvider>
                {config.classification ? (
                  <input
                    type="hidden"
                    name="classification"
                    value={JSON.stringify(config.classification)}
                  />
                ) : null}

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
                  className={cn(
                    "transition-all duration-300",
                    isPreviewOpen ? "flex-1 min-h-0" : "shrink-0",
                  )}
                />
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
