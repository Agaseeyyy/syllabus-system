"use client";

import { useActionState, useCallback, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FormSubmitButton } from "@/components/form-submit-button";
import { Input } from "@/components/ui/input";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { FileUploadDropzone5 } from "@/components/file-upload-dropzone-5";
import { StructureConfigPanel } from "./StructureConfigPanel";
import type { LockedFieldsState } from "./StructureConfigPanel.parts";
import { configureStructure, createTemplate } from "../action";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { type TemplateStructure } from "../type";

const DOCX_ACCEPT =
  ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_TEMPLATE_BYTES = 10 * 1024 * 1024;

export function UploadTemplateDialog({
  children,
}: {
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);

  const [templateFiles, setTemplateFiles] = useState<File[]>([]);
  const selectedFileRef = useRef<File | null>(null);

  const templateUploadAction = useCallback(
    async (prevState: unknown, formData: FormData) => {
      const file = selectedFileRef.current;
      if (file) {
        formData.set("file", file);
      }
      return createTemplate(prevState, formData);
    },
    [],
  );

  const [createTemplateState, createTemplateAction] = useActionState(
    templateUploadAction,
    undefined,
  );
  const configureStructureActionWithId = configureStructure.bind(
    null,
    createTemplateState?.templateId,
  );
  const [configureStructureState, configureStructureAction] = useActionState(
    configureStructureActionWithId,
    undefined,
  );
  const [extractedStructure, setExtractedStructure] =
    useState<TemplateStructure>({ variables: [], loops: [] });
  const [extractedLockedFields, setExtractedLockedFields] =
    useState<LockedFieldsState>({});

  function resetFileState() {
    setTemplateFiles([]);
    selectedFileRef.current = null;
  }

  function resetWizardPayload() {
    setExtractedStructure({ variables: [], loops: [] });
    setExtractedLockedFields({});
  }

  useActionFeedback({
    state: createTemplateState,
    successMessage: "Template uploaded successfully!",
    errorMessage: "Failed to upload template!",
    onSuccess: () => {
      resetFileState();
      setExtractedStructure(
        createTemplateState?.structure ?? { variables: [], loops: [] },
      );
      setExtractedLockedFields(
        (createTemplateState?.lockedFields as LockedFieldsState | undefined) ??
          {},
      );
      setStep(2);
    },
    onSettled: () => {
      resetFileState();
    },
  });

  useActionFeedback({
    state: configureStructureState,
    successMessage: "Template configuration saved!",
    errorMessage: "Failed to save configuration!",
    onSuccess: () => {
      setOpen(false);
      setStep(1);
      resetWizardPayload();
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        setStep(1);
        if (!value) {
          resetFileState();
          resetWizardPayload();
        }
      }}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {step === 1
              ? "Upload New Template"
              : "Configure Template Structure"}
          </DialogTitle>
          <DialogDescription>
            {step === 1
              ? "Upload a .docx file and provide basic details."
              : "Review the extracted structure. Lock fields that should be auto-filled by the system."}
          </DialogDescription>
        </DialogHeader>

        {step === 1 && (
          <form action={createTemplateAction} className="flex flex-col gap-4">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="name">Template Name</FieldLabel>
                <Input
                  name="name"
                  defaultValue={
                    (createTemplateState?.formData?.name as string) || ""
                  }
                  placeholder="e.g. CICS Standard Syllabus"
                  aria-invalid={!!createTemplateState?.errors?.name}
                />
                {createTemplateState?.errors?.name && (
                  <FieldDescription className="text-destructive">
                    {createTemplateState?.errors?.name?.join(", ")}
                  </FieldDescription>
                )}
              </Field>

              <Field>
                <FieldLabel htmlFor="description">Description</FieldLabel>
                <Textarea
                  name="description"
                  defaultValue={
                    (createTemplateState?.formData?.description as string) || ""
                  }
                  placeholder="Optional context for this template..."
                  className="min-h-[80px]"
                />
              </Field>

              <Field>
                <FieldLabel>Template File (.docx)</FieldLabel>
                <FileUploadDropzone5
                  className="max-w-none"
                  accept={DOCX_ACCEPT}
                  maxSize={MAX_TEMPLATE_BYTES}
                  invalid={!!createTemplateState?.errors?.file}
                  label="Template DOCX upload"
                  heading="Drop syllabus template here"
                  subheading="Word (.docx) only. Max 10MB."
                  browseLabel="Select file"
                  value={templateFiles}
                  onValueChange={(files) => {
                    const last = files.at(-1);
                    const next = last ? [last] : [];
                    setTemplateFiles(next);
                    selectedFileRef.current = last ?? null;
                  }}
                />
                {createTemplateState?.errors?.file && (
                  <FieldDescription className="text-destructive">
                    {createTemplateState?.errors?.file?.join(", ")}
                  </FieldDescription>
                )}
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <FormSubmitButton
                idleText="Upload & Continue"
                pendingText="Uploading..."
              />
            </DialogFooter>
          </form>
        )}

        {step === 2 && (
          <div className="grid gap-6">
            <form
              action={configureStructureAction}
              className="flex flex-col gap-4"
            >
              <StructureConfigPanel
                key={createTemplateState?.templateId ?? "pending"}
                structure={extractedStructure}
                lockedFields={extractedLockedFields}
              />
              <DialogFooter>
                <FormSubmitButton
                  idleText="Save Configuration"
                  pendingText="Saving..."
                />
              </DialogFooter>
            </form>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
