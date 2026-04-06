import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { FormSubmitButton } from '@/components/form-submit-button';
import { useActionFeedback } from '@/hooks/use-action-feedback';
import { StructureConfigPanel } from './StructureConfigPanel';
import { configureStructure, getStructureAndLockedFields } from '../action';
import { useActionState, useEffect, useState } from 'react';
import { TemplateConfiguration } from '../type';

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
  const [config, setConfig] = useState<TemplateConfiguration | null>(null);
  const [loading, setLoading] = useState(false);

  const configureStructureActionWithId = configureStructure.bind(
    null,
    template.id
  );
  const [state, action] = useActionState(
    configureStructureActionWithId,
    undefined
  );

  useEffect(() => {
    if (!open || !template.id) return;

    async function loadTemplate() {
      setLoading(true);
      try {
        const result = await getStructureAndLockedFields(template.id);
        if (result.success) {
          setConfig({
            structure: result.structure,
            lockedFields: result.lockedFields,
          });
          console.log({
            structure: result.structure,
            lockedFields: result.lockedFields,
          });
        }
      } finally {
        setLoading(false);
      }
    }

    loadTemplate();
  }, [open, template.id]);

  useActionFeedback({
    state,
    successMessage: 'Template configuration saved!',
    errorMessage: 'Failed to save configuration!',
    onSuccess: () => onOpenChange(false),
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-2xl overflow-y-auto">
        <form action={action} className="flex h-full flex-col gap-6">
          <SheetHeader className="text-left">
            <SheetTitle>Configure Structure</SheetTitle>
            <SheetDescription>
              Manage fields for{' '}
              <span className="font-medium text-foreground">
                {template.name}
              </span>
              . Locked fields require system values instead of user input.
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 px-4">
            {loading ? (
              <div>Loading configuration...</div>
            ) : config ? (
              <StructureConfigPanel
                structure={config.structure}
                lockedFields={config.lockedFields}
              />
            ) : null}
          </div>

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
