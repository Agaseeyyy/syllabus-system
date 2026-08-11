"use client";

import { useState } from "react";
import { Brain } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { DialogFooter } from "@/shared/components/ui/dialog";
import {
  StructureConfigPanel,
  type StructureConfigPanelState,
} from "./structure-config-panel";
import { TemplatePreviewPane } from "./template-preview-pane";
import type {
  LockedFieldsState,
  TemplateClassification,
} from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

export type UploadTemplateStructureReviewStepProps = {
  formAction: (formData: FormData) => void;
  createdTemplateId: string;
  classification: TemplateClassification | null;
  analyzeError: string | null;
  totalVars: number;
  totalLoops: number;
  totalLocked: number;
  initialStructure: {
    structure: TemplateStructure;
    lockedFields: LockedFieldsState;
    defaultFields: LockedFieldsState;
  };
  onSkip: () => void;
};

export function UploadTemplateStructureReviewStep({
  formAction,
  createdTemplateId,
  classification,
  analyzeError,
  totalVars,
  totalLoops,
  totalLocked,
  initialStructure,
  onSkip,
}: UploadTemplateStructureReviewStepProps) {
  const [configState, setConfigState] =
    useState<StructureConfigPanelState | null>(null);

  const previewState = configState ?? initialStructure;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
      <form
        action={formAction}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden"
      >
        {classification ? (
          <div className="flex items-center gap-2 rounded-lg bg-primary/5 px-3 py-2">
            <Brain className="size-4 text-primary shrink-0" />
            <span className="text-sm font-medium text-foreground">
              AI Detected
            </span>
            <div className="flex gap-1.5 ml-auto">
              <Badge variant="secondary" className="h-5 text-xs">
                {totalVars} fields
              </Badge>
              <Badge variant="secondary" className="h-5 text-xs">
                {totalLoops} loops
              </Badge>
              <Badge variant="secondary" className="h-5 text-xs">
                {totalLocked} locked
              </Badge>
            </div>
          </div>
        ) : null}

        {analyzeError ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <span className="min-w-0 flex-1">{analyzeError}</span>
          </div>
        ) : null}

        <StructureConfigPanel
          key={createdTemplateId || "pending"}
          structure={initialStructure.structure}
          lockedFields={initialStructure.lockedFields}
          defaultFields={initialStructure.defaultFields}
          onStateChange={setConfigState}
        />
        {classification ? (
          <input
            type="hidden"
            name="classification"
            value={JSON.stringify(classification)}
          />
        ) : null}

        <DialogFooter className="shrink-0">
          <Button type="button" variant="outline" onClick={onSkip}>
            Skip (Manual)
          </Button>
          <Button type="submit">Save Configuration</Button>
        </DialogFooter>
      </form>

      <div className="shrink-0">
        <TemplatePreviewPane
          templateId={createdTemplateId}
          structure={previewState.structure}
          lockedFields={previewState.lockedFields}
          defaultFields={previewState.defaultFields}
        />
      </div>
    </div>
  );
}
