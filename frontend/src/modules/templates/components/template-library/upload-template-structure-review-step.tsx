"use client";

import { Brain } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { DialogFooter } from "@/shared/components/ui/dialog";
import { StructureConfigPanel } from "./structure-config-panel";
import type {
  LockedFieldsState,
  TemplateClassification,
} from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

export type UploadTemplateStructureReviewStepProps = {
  formAction: (formData: FormData) => void;
  createdTemplateId: string;
  classification: TemplateClassification | null;
  totalVars: number;
  totalLoops: number;
  totalLocked: number;
  initialStructure: {
    structure: TemplateStructure;
    lockedFields: LockedFieldsState;
    defaultFields: LockedFieldsState;
  };
  templateMetadata: {
    name: string;
    description: string;
  };
  onSkip: () => void;
};

export function UploadTemplateStructureReviewStep({
  formAction,
  createdTemplateId,
  classification,
  totalVars,
  totalLoops,
  totalLocked,
  initialStructure,
  templateMetadata,
  onSkip,
}: UploadTemplateStructureReviewStepProps) {
  return (
    <div className="grid gap-6">
      <form action={formAction} className="flex flex-col gap-4 max-h-[80svh]">
        {classification ? (
          <div className="flex items-center gap-2 rounded-lg bg-primary/5 px-3 py-2">
            <Brain className="size-4 text-primary shrink-0" />
            <span className="text-sm font-medium text-foreground">
              AI Detected
            </span>
            <div className="flex gap-1.5 ml-auto">
              <Badge variant="secondary" className="h-5 text-[10px]">
                {totalVars} fields
              </Badge>
              <Badge variant="secondary" className="h-5 text-[10px]">
                {totalLoops} loops
              </Badge>
              <Badge variant="secondary" className="h-5 text-[10px]">
                {totalLocked} locked
              </Badge>
            </div>
          </div>
        ) : null}

        <StructureConfigPanel
          key={createdTemplateId || "pending"}
          structure={initialStructure.structure}
          lockedFields={initialStructure.lockedFields}
          defaultFields={initialStructure.defaultFields}
        />
        {classification ? (
          <input
            type="hidden"
            name="classification"
            value={JSON.stringify(classification)}
          />
        ) : null}
        <input type="hidden" name="name" value={templateMetadata.name} />
        <input
          type="hidden"
          name="description"
          value={templateMetadata.description}
        />

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onSkip}>
            Skip (Manual)
          </Button>
          <Button type="submit">Save Configuration</Button>
        </DialogFooter>
      </form>
    </div>
  );
}
