"use client";

import * as React from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";

type LockedFieldsSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Mock data props
  templateName: string;
  lockedFields: Record<string, string>;
};

export function LockedFieldsDrawer({
  open,
  onOpenChange,
  templateName,
  lockedFields: initialLockedFields,
}: LockedFieldsSheetProps) {
  const [lockedFields, setLockedFields] = React.useState(initialLockedFields);

  const handleSave = () => {
    // Mock save success
    onOpenChange(false);
  };

  const handleValueChange = (key: string, value: string) => {
    setLockedFields((prev) => ({ ...prev, [key]: value }));
  };

  const lockedKeys = Object.keys(lockedFields);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex flex-col gap-6 sm:max-w-md overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle>Edit Locked Fields</SheetTitle>
          <SheetDescription>
            Update the system values for locked fields in <span className="font-medium text-foreground">{templateName}</span>.
            These changes take effect immediately for future exports.
          </SheetDescription>
        </SheetHeader>

        {lockedKeys.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-muted/30 rounded-lg border border-dashed">
            <p className="text-sm font-medium text-foreground">No locked fields found</p>
            <p className="text-xs text-muted-foreground mt-1">This template doesn&apos;t have any fields configured as locked.</p>
          </div>
        ) : (
          <FieldGroup className="flex-1 px-4">
            {lockedKeys.map((key) => (
              <Field key={key}>
                <FieldLabel>{key}</FieldLabel>
                <Input
                  value={lockedFields[key] || ""}
                  onChange={(e) => handleValueChange(key, e.target.value)}
                  placeholder="Enter value..."
                />
              </Field>
            ))}
          </FieldGroup>
        )}

        {lockedKeys.length > 0 && (
          <SheetFooter className="mt-auto">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave}>Save Changes</Button>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}
