'use client';

import { useActionState, useCallback } from 'react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormSubmitButton } from '@/components/form-submit-button';
import { useActionFeedback } from '@/hooks/use-action-feedback';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { getLockedFields, updateLockedFields } from '../action';
import {
  TemplateSheetBody,
  TemplateSheetEmptyState,
  TemplateSheetLoadingState,
} from './TemplateSheetState';
import { useTemplateConfiguration } from './use-template-configuration';

type LockedFieldsSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template: { name: string; id: string };
};

export function LockedFieldsDrawer({
  open,
  onOpenChange,
  template,
}: LockedFieldsSheetProps) {
  const updateLockedFieldsWithId = updateLockedFields.bind(null, template.id);
  const [state, action] = useActionState(updateLockedFieldsWithId, undefined);

  const loadLockedFields = useCallback(async (templateId: string) => {
    const result = await getLockedFields(templateId);
    if (!result.success) return null;
    return result.lockedFields.lockedFields;
  }, []);

  const { data, loading, setData } = useTemplateConfiguration<Record<string, string>>({
    open,
    templateId: template.id,
    load: loadLockedFields,
  });

  const lockedFields = data ?? {};

  const handleValueChange = (key: string, value: string) => {
    setData((prev) => ({ ...(prev ?? {}), [key]: value }));
  };

  useActionFeedback({
    state,
    successMessage: 'Template configuration saved!',
    errorMessage: 'Failed to save configuration!',
    onSuccess: () => onOpenChange(false),
  });

  const lockedKeys = Object.keys(lockedFields ?? {});

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-md overflow-y-auto">
        <form action={action} className="flex flex-col gap-6 h-full">
          <SheetHeader className="text-left">
            <SheetTitle>Edit Locked Fields</SheetTitle>
            <SheetDescription>
              Update the system values for locked fields in{' '}
              <span className="font-medium text-foreground">
                {template.name}
              </span>
              . These changes take effect immediately for future exports.
            </SheetDescription>
          </SheetHeader>

          <TemplateSheetBody>
            {loading ? (
              <TemplateSheetLoadingState />
            ) : lockedKeys.length === 0 ? (
              <TemplateSheetEmptyState
                title="No locked fields found"
                description="This template doesn&apos;t have any fields configured as locked."
              />
            ) : (
              <FieldGroup>
                {lockedKeys.map((key) => (
                  <Field key={key}>
                    <FieldLabel>{key}</FieldLabel>
                    <Input
                      value={lockedFields[key] || ''}
                      onChange={(e) => handleValueChange(key, e.target.value)}
                      placeholder="Enter value..."
                    />
                  </Field>
                ))}
              </FieldGroup>
            )}
          </TemplateSheetBody>

          {lockedKeys.length > 0 && (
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
              />
            </SheetFooter>
          )}
        </form>
      </SheetContent>
    </Sheet>
  );
}
