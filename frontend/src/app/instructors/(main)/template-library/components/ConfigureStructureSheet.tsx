import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { FormSubmitButton } from "@/components/form-submit-button";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { StructureConfigPanel } from "./StructureConfigPanel";
import { configureStructure, getStructureAndLockedFields } from "../action";
import { useActionState, useCallback } from "react";
import { TemplateConfiguration } from "../type";
import {
  TemplateSheetBody,
  TemplateSheetEmptyState,
  TemplateSheetLoadingState,
} from "./TemplateSheetState";
import { useTemplateConfiguration } from "./use-template-configuration";
import { cn } from "@/lib/utils";

type ConfigureStructureSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template: { id: string; name: string };
};

export function ConfigureStructureSheet({
  open,
  onOpenChange,
  template,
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

    return {
      structure: result.structure,
      lockedFields: result.lockedFields,
    } satisfies TemplateConfiguration;
  }, []);

  const { data: config, loading } =
    useTemplateConfiguration<TemplateConfiguration>({
      open,
      templateId: template.id,
      load: loadTemplateConfiguration,
    });

  useActionFeedback({
    state,
    successMessage: "Template configuration saved!",
    errorMessage: "Failed to save configuration!",
    onSuccess: () => onOpenChange(false),
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-2xl!">
        <form action={action} className="flex min-h-0 flex-1 flex-col gap-6">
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
              <StructureConfigPanel
                structure={config.structure}
                lockedFields={config.lockedFields}
              />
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
