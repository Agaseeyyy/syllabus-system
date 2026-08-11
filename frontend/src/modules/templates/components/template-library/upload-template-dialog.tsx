"use client";

import { useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import { cn } from "@/shared/utils/utils";
import { useUploadTemplateWizard } from "@/modules/templates/hooks/use-upload-template-dialog";
import {
  UploadTemplateDropzoneStep,
  type ExistingTemplate,
} from "./upload-template-dropzone-step";
import { UploadTemplateStructureReviewStep } from "./upload-template-structure-review-step";

export function UploadTemplateDialog({
  children,
  existingTemplate,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: {
  children?: React.ReactNode;
  existingTemplate?: ExistingTemplate | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const isControlled = controlledOpen !== undefined;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = isControlled ? controlledOpen : internalOpen;

  const setOpen = (next: boolean) => {
    controlledOnOpenChange?.(next);
    if (!isControlled) {
      setInternalOpen(next);
    }
  };

  const { state, actions } = useUploadTemplateWizard({
    existingTemplate: existingTemplate ?? undefined,
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (value && existingTemplate) {
          actions.resetFileState();
          actions.resetWizardPayload();
        }
        setOpen(value);
        if (!value) {
          actions.resetFileState();
          actions.resetWizardPayload();
        }
      }}
    >
      {!isControlled && children ? (
        <DialogTrigger asChild>{children}</DialogTrigger>
      ) : null}
      <DialogContent
        className={cn(
          "flex flex-col",
          state.step === 1
            ? "sm:max-w-lg!"
            : "sm:max-w-5xl! max-h-[calc(100svh-2rem)] overflow-hidden",
        )}
      >
        <DialogHeader>
          <DialogTitle>
            {state.step === 1
              ? existingTemplate?.id
                ? "Replace template file"
                : "Upload New Template"
              : "Configure Template"}
          </DialogTitle>
          <DialogDescription>
            {state.step === 1
              ? existingTemplate?.id
                ? "Upload a new .docx to replace the stored file, then review the extracted structure."
                : "Upload a .docx file and provide basic details."
              : "Review AI-detected fields. Lock fields and set values, then save."}
          </DialogDescription>
        </DialogHeader>

        {state.step === 1 ? (
          <UploadTemplateDropzoneStep
            existingTemplate={existingTemplate ?? undefined}
            isReplace={Boolean(existingTemplate?.id)}
            formKey={state.formKey}
            templateFiles={state.templateFiles}
            isUploading={state.isUploading}
            analyzeError={state.analyzeError}
            templateName={state.templateMetadata.name}
            templateDescription={state.templateMetadata.description}
            onTemplateFilesChange={actions.setTemplateFiles}
            onSelectedFileChange={actions.setSelectedFile}
            onTemplateNameChange={actions.setTemplateName}
            onTemplateDescriptionChange={actions.setTemplateDescription}
            onCancel={() => setOpen(false)}
            onUploadAndAnalyze={actions.handleUploadAndAnalyze}
          />
        ) : (
          <UploadTemplateStructureReviewStep
            formAction={actions.configureStructureAction}
            createdTemplateId={state.createdTemplateId}
            classification={state.classification}
            analyzeError={state.analyzeError}
            totalVars={state.totalVars}
            totalLoops={state.totalLoops}
            totalLocked={state.totalLocked}
            initialStructure={state.initialStructure}
            onSkip={actions.handleSkipToManual}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
