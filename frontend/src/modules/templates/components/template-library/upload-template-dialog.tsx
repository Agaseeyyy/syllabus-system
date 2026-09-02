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
  onSuccess,
}: {
  children?: React.ReactNode;
  existingTemplate?: ExistingTemplate | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSuccess?: (template: { id: string; name: string }) => void;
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
    onSuccess: (uploadedTemplate) => {
      setOpen(false);
      actions.resetFileState();
      actions.resetWizardPayload();
      onSuccess?.(uploadedTemplate);
    },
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
      <DialogContent className="sm:max-w-lg! flex flex-col">
        <DialogHeader>
          <DialogTitle>
            {existingTemplate?.id
              ? "Replace template file"
              : "Upload New Template"}
          </DialogTitle>
          <DialogDescription>
            {existingTemplate?.id
              ? "Upload a new .docx to replace the stored file, then configure its structure in the editor."
              : "Upload a .docx file and provide basic details."}
          </DialogDescription>
        </DialogHeader>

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
      </DialogContent>
    </Dialog>
  );
}
