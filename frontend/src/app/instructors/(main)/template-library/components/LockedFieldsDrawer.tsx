'use client';

import { useActionState, useEffect, useState } from 'react';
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
  const [lockedFields, setLockedFields] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const updateLockedFieldsWithId = updateLockedFields.bind(null, template.id);
  const [state, action] = useActionState(updateLockedFieldsWithId, undefined);

  const handleValueChange = (key: string, value: string) => {
    setLockedFields((prev) => ({ ...prev, [key]: value }));
  };

  useEffect(() => {
    if (!open || !template.id) return;

    async function loadTemplate() {
      setLoading(true);
      try {
        const result = await getLockedFields(template.id);
        if (result.success) {
          setLockedFields(result.lockedFields.lockedFields);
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

          <div className="px-4 h-full">
            {loading ? (
              <div>Loading configuration...</div>
            ) : lockedKeys.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-muted/30 rounded-lg border border-dashed">
                <p className="text-sm font-medium text-foreground">
                  No locked fields found
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  This template doesn&apos;t have any fields configured as
                  locked.
                </p>
              </div>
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
          </div>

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
