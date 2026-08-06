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
import { StructureConfigPanel, type StructureConfigPanelState } from "./structure-config-panel";
import { TemplatePreviewPane } from "./template-preview-pane";
import { analyzeTemplateById } from "@/modules/templates/actions/analyze-template-by-id.action";
import { configureStructure } from "@/modules/templates/actions/configure-structure.action";
import { useActionState, useCallback, useState } from "react";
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
  template: { id: string; name: string };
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

  const savedStructure = initialConfiguration?.structure ?? null;
  const hasSavedStructure =
    (savedStructure?.variables?.length ?? 0) > 0 ||
    (savedStructure?.loops?.length ?? 0) > 0;
  const needsAnalysis =
    !!initialConfiguration &&
    (!hasSavedStructure || !initialConfiguration.fileHasStructure);

  const loadAnalyzedConfiguration = useCallback(async (templateId: string) => {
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

  const { data: analyzedConfig, loading: analyzing } =
    useTemplateConfiguration<LoadedTemplateConfiguration>({
      open: open && needsAnalysis,
      templateId: template.id,
      load: loadAnalyzedConfiguration,
    });

  const config: LoadedTemplateConfiguration | null = needsAnalysis
    ? analyzedConfig
    : initialConfiguration
      ? {
          structure: savedStructure ?? { variables: [], loops: [] },
          lockedFields: (initialConfiguration.lockedFields ?? {}) as LockedFieldsState,
          defaultFields: (initialConfiguration.lockedFields ?? {}) as LockedFieldsState,
          classification: null,
        }
      : null;

  const loading =
    initialConfiguration === undefined || (needsAnalysis && analyzing);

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
      <SheetContent className="w-full! sm:max-w-5xl! flex flex-col h-full">
        <form
          action={action}
          className="grid min-h-0 flex-1 grid-cols-2 gap-4 overflow-hidden"
        >
          <div className="flex min-h-0 flex-col gap-6 overflow-hidden">
            <SheetHeader className="text-left">
              <SheetTitle>Configure Structure</SheetTitle>
              <SheetDescription>
                Manage fields for{" "}
                <span className="font-medium text-foreground">
                  {template.name}
                </span>
                . Locked fields require system values instead of user input.
              </SheetDescription>
            </SheetHeader>
            <TemplateSheetBody>
              {loading ? (
                <TemplateSheetLoadingState />
              ) : config ? (
                <>
                  <StructureConfigPanel
                    structure={config.structure}
                    lockedFields={config.lockedFields}
                    defaultFields={config.defaultFields}
                    onStateChange={setConfigState}
                  />
                  {config.classification ? (
                    <input
                      type="hidden"
                      name="classification"
                      value={JSON.stringify(config.classification)}
                    />
                  ) : null}
                </>
              ) : (
                <TemplateSheetEmptyState
                  title="No structure found"
                  description="This template has not been configured with editable structure yet."
                />
              )}
            </TemplateSheetBody>

            <SheetFooter className="mt-auto">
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
          </div>

          <TemplatePreviewPane
            templateId={template.id}
            structure={
              configState?.structure ?? config?.structure ?? { variables: [], loops: [] }
            }
            lockedFields={
              (configState?.lockedFields ?? config?.lockedFields ?? {}) as LockedFieldsState
            }
            defaultFields={configState?.defaultFields ?? config?.defaultFields ?? {}}
          />
        </form>
      </SheetContent>
    </Sheet>
  );
}
