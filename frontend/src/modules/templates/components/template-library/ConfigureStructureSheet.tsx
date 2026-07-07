import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import { Button } from "@/shared/components/ui/button";
import { FormSubmitButton } from "@/shared/components/form-submit-button";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { StructureConfigPanel } from "./StructureConfigPanel";
import {
  analyzeTemplateById,
  configureStructure,
  getStructureAndLockedFields,
} from "@/modules/templates/actions/template.action";
import { useActionState, useCallback } from "react";
import {
  classificationToStructureWithDefaults,
  type TemplateClassification,
  type TemplateConfiguration,
  type TemplateSemanticStructure,
  type LockedFieldsState,
} from "@/modules/templates/types";
import {
  TemplateSheetBody,
  TemplateSheetEmptyState,
  TemplateSheetLoadingState,
} from "./TemplateSheetState";
import { useTemplateConfiguration } from "@/modules/templates/components/structure-config/use-template-configuration";

type ConfigureStructureSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  refreshKey?: number;
  template: { id: string; name: string };
  onSaved?: () => void;
};

type LoadedTemplateConfiguration = TemplateConfiguration & {
  defaultFields: LockedFieldsState;
  classification: TemplateClassification | null;
};

export function ConfigureStructureSheet({
  open,
  onOpenChange,
  refreshKey,
  template,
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

  const loadTemplateConfiguration = useCallback(async (templateId: string) => {
    const result = await getStructureAndLockedFields(templateId);
    if (!result.success) return null;

    const savedStructure = result.structure ?? { variables: [], loops: [] };
    const hasSavedStructure =
      (savedStructure.variables?.length ?? 0) > 0 ||
      (savedStructure.loops?.length ?? 0) > 0;

    if (!hasSavedStructure || !result.fileHasStructure) {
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
    }

    return {
      structure: savedStructure,
      lockedFields: result.lockedFields,
      defaultFields: (result.lockedFields ?? {}) as LockedFieldsState,
      classification: null,
    };
  }, []);

  const { data: config, loading } =
    useTemplateConfiguration<LoadedTemplateConfiguration>({
      open,
      templateId: template.id,
      load: loadTemplateConfiguration,
      refreshKey,
    });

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
      <SheetContent className="sm:max-w-2xl!">
        <form
          action={action}
          className="flex min-h-0 flex-1 flex-col gap-6"
        >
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
        </form>
      </SheetContent>
    </Sheet>
  );
}
