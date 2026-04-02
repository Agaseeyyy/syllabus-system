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
import { StructureConfigPanel } from "./StructureConfigPanel";

type ConfigureStructureSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  templateName: string;
};

const MOCK_STRUCTURE = {
  variables: [
    { name: "institutionName", locked: true },
    { name: "collegeName", locked: false },
    { name: "courseTitle", locked: false },
    { name: "instructor", locked: false },
  ],
  loops: [
    {
      name: "topics",
      fields: [
        { name: "title", locked: false },
        { name: "hours", locked: false },
      ],
    },
  ],
};

export function ConfigureStructureSheet({
  open,
  onOpenChange,
  templateName,
}: ConfigureStructureSheetProps) {
  const handleSave = () => {
    // Mock save logic
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex flex-col gap-6 sm:max-w-2xl overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle>Configure Structure</SheetTitle>
          <SheetDescription>
            Manage fields for <span className="font-medium text-foreground">{templateName}</span>. 
            Locked fields require system values instead of user input.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 px-4">
          <StructureConfigPanel structure={MOCK_STRUCTURE} lockedFields={{}} />
        </div>

        <SheetFooter className="mt-auto">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Save Configuration</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
