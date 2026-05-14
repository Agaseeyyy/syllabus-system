"use client";

import {
  useActionState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
import { configureStructure, uploadTemplate } from "../action";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { cn } from "@/lib/utils";
import type { Template, TemplateStructure } from "../type";

type ExistingTemplate = Pick<Template, "id" | "name" | "description">;

const DOCX_ACCEPT =
  ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_TEMPLATE_BYTES = 10 * 1024 * 1024;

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
  const isReplace = Boolean(existingTemplate?.id);
  const isControlled = controlledOpen !== undefined;

  const [internalOpen, setInternalOpen] = useState(false);
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    controlledOnOpenChange?.(next);
    if (!isControlled) setInternalOpen(next);
  };

  const [step, setStep] = useState<1 | 2>(1);

  const [templateFiles, setTemplateFiles] = useState<File[]>([]);
  const selectedFileRef = useRef<File | null>(null);

  const templateUploadAction = useCallback(
    async (prevState: unknown, formData: FormData) => {
      const file = selectedFileRef.current;
      if (file) {
        formData.set("file", file);
      }
      return uploadTemplate(prevState, formData);
    },
    [],
  );

  const [uploadState, uploadAction] = useActionState(
    templateUploadAction,
    undefined,
  );

  const structureTemplateId =
    existingTemplate?.id ?? uploadState?.templateId ?? "";

  const configureStructureActionWithId = useMemo(
    () => configureStructure.bind(null, structureTemplateId),
    [structureTemplateId],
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

  useEffect(() => {
    if (open && isReplace) {
      setStep(1);
      resetFileState();
      resetWizardPayload();
    }
  }, [open, isReplace, existingTemplate?.id]);

  useActionFeedback({
    state: uploadState,
    successMessage: isReplace
      ? "Template file replaced!"
      : "Template uploaded successfully!",
    errorMessage: isReplace
      ? "Failed to replace template file!"
      : "Failed to upload template!",
    onSuccess: () => {
      resetFileState();
      setExtractedStructure(
        uploadState?.structure ?? { variables: [], loops: [] },
      );
      setExtractedLockedFields(
        (uploadState?.lockedFields as LockedFieldsState | undefined) ?? {},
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

  const formKey =
    isReplace && existingTemplate ? `replace-${existingTemplate.id}` : "create";

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) {
          setStep(1);
          resetFileState();
          resetWizardPayload();
        }
      }}
    >
      {!isControlled && children ? (
        <DialogTrigger asChild>{children}</DialogTrigger>
      ) : null}
      <DialogContent className={cn(step === 2 && "sm:max-w-2xl!")}>
        <DialogHeader>
          <DialogTitle>
            {step === 1
              ? isReplace
                ? "Replace template file"
                : "Upload New Template"
              : "Configure Template Structure"}
          </DialogTitle>
          <DialogDescription>
            {step === 1
              ? isReplace
                ? "Upload a new .docx to replace the stored file. Version increments and field locks stay until you save structure below."
                : "Upload a .docx file and provide basic details."
              : "Review the extracted structure. Lock fields that should be auto-filled by the system."}
          </DialogDescription>
        </DialogHeader>

        {step === 1 && (
          <form
            key={formKey}
            action={uploadAction}
            className="flex flex-col gap-4"
          >
            {existingTemplate?.id ? (
              <input
                type="hidden"
                name="templateId"
                value={existingTemplate.id}
              />
            ) : null}

            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="name">Template Name</FieldLabel>
                <Input
                  name="name"
                  defaultValue={
                    (uploadState?.formData?.name as string) ||
                    existingTemplate?.name ||
                    ""
                  }
                  placeholder="e.g. CICS Standard Syllabus"
                  aria-invalid={!!uploadState?.errors?.name}
                />
                {uploadState?.errors?.name && (
                  <FieldDescription className="text-destructive">
                    {uploadState?.errors?.name?.join(", ")}
                  </FieldDescription>
                )}
              </Field>

              <Field>
                <FieldLabel htmlFor="description">Description</FieldLabel>
                <Textarea
                  name="description"
                  defaultValue={
                    (uploadState?.formData?.description as string) ||
                    existingTemplate?.description ||
                    ""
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
                  invalid={!!uploadState?.errors?.file}
                  label={
                    isReplace ? "Replace template DOCX" : "Template DOCX upload"
                  }
                  heading={
                    isReplace
                      ? "Drop replacement template here"
                      : "Drop syllabus template here"
                  }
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
                {uploadState?.errors?.file && (
                  <FieldDescription className="text-destructive">
                    {Array.isArray(uploadState.errors.file)
                      ? uploadState.errors.file.join(", ")
                      : String(uploadState.errors.file)}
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
                idleText={
                  isReplace ? "Replace & continue" : "Upload & continue"
                }
                pendingText={isReplace ? "Replacing..." : "Uploading..."}
              />
            </DialogFooter>
          </form>
        )}

        {step === 2 && (
          <div className="grid gap-6">
            <form
              action={configureStructureAction}
              className="flex flex-col gap-4 max-h-[80svh]"
            >
              <StructureConfigPanel
                key={structureTemplateId || "pending"}
                structure={extractedStructure}
                lockedFields={extractedLockedFields}
              />
              <DialogFooter>
                <FormSubmitButton
                  idleText="Save configuration"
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
