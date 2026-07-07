"use client";

import {
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Brain, Loader2 } from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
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
import {
  analyzeTemplateById,
  configureStructure,
  uploadTemplate,
} from "../action";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import { cn } from "@/lib/utils";
import {
  classificationToStructureWithDefaults,
  type TemplateClassification,
  type TemplateStructure,
  type TemplateSemanticStructure,
} from "../type";
import type { LockedFieldsState } from "./StructureConfigPanel.parts";

const DOCX_ACCEPT =
  ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_TEMPLATE_BYTES = 10 * 1024 * 1024;

type ExistingTemplate = {
  id: string;
  name: string;
  description?: string | null;
};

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
    if (!isControlled) {
      setInternalOpen(next);
    }
  };

  const [step, setStep] = useState<1 | 2>(1);

  const [templateFiles, setTemplateFiles] = useState<File[]>([]);
  const selectedFileRef = useRef<File | null>(null);

  const [aiAnalysisResult, setAiAnalysisResult] = useState<{
    classification: TemplateClassification;
    semanticStructure: TemplateSemanticStructure | null;
  } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [createdTemplateId, setCreatedTemplateId] = useState<string>("");
  const [templateMetadata, setTemplateMetadata] = useState({
    name: existingTemplate?.name ?? "",
    description: existingTemplate?.description ?? "",
  });

  const configureStructureActionWithId = useCallback(
    (prevState: unknown, formData: FormData) =>
      configureStructure(createdTemplateId, prevState, formData),
    [createdTemplateId],
  );

  const [configureStructureState, configureStructureAction] = useActionState(
    configureStructureActionWithId,
    undefined,
  );

  const initialStructure = aiAnalysisResult
    ? classificationToStructureWithDefaults(
        aiAnalysisResult.classification,
        aiAnalysisResult.semanticStructure,
      )
      : {
          structure: { variables: [], loops: [] } as TemplateStructure,
          lockedFields: {} as LockedFieldsState,
          defaultFields: {} as LockedFieldsState,
        };

  function resetFileState() {
    setTemplateFiles([]);
    selectedFileRef.current = null;
  }

  function resetWizardPayload() {
    setAiAnalysisResult(null);
    setAnalyzeError(null);
    setIsUploading(false);
    setCreatedTemplateId("");
    setTemplateMetadata({
      name: existingTemplate?.name ?? "",
      description: existingTemplate?.description ?? "",
    });
  }

  useEffect(() => {
    if (open && isReplace) {
      setStep(1);
      resetFileState();
      resetWizardPayload();
    }
  }, [open, isReplace, existingTemplate?.id]);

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

  async function handleUploadAndAnalyze() {
    const file = selectedFileRef.current;
    if (!file) return;

    setIsUploading(true);
    setAnalyzeError(null);

    try {
      const nameInput = document.querySelector<HTMLInputElement>(
        'dialog [name="name"]',
      );
      const descInput = document.querySelector<HTMLTextAreaElement>(
        'dialog [name="description"]',
      );
      const metadata = {
        name: nameInput?.value || "Untitled Template",
        description: descInput?.value || "",
      };

      const createFormData = new FormData();
      createFormData.set("name", metadata.name);
      createFormData.set("description", metadata.description);
      createFormData.set("file", file);
      if (existingTemplate?.id) {
        createFormData.set("templateId", existingTemplate.id);
      }

      const createResult = await uploadTemplate(undefined, createFormData);

      if (!createResult?.success || !createResult?.templateId) {
        setAnalyzeError(
          createResult?.errors?.name?.join(", ") ||
            createResult?.errors?.file?.join(", ") ||
            (isReplace ? "Failed to replace template" : "Failed to create template")
        );
        setIsUploading(false);
        return;
      }

      setCreatedTemplateId(createResult.templateId);
      setTemplateMetadata(metadata);

      const analyzeResult = await analyzeTemplateById(createResult.templateId);

      console.log("[Frontend] analyzeResult:", JSON.stringify(analyzeResult, null, 2));

      if (analyzeResult.success && analyzeResult.classification) {
        const classification = analyzeResult.classification as TemplateClassification;
        const structure = classificationToStructureWithDefaults(
          classification,
          (analyzeResult.semanticStructure ?? null) as TemplateSemanticStructure | null,
        );
        console.log("[Frontend] classificationToStructure:", JSON.stringify(structure, null, 2));
        console.log("[Frontend] configure lockedFields:", JSON.stringify(structure.lockedFields, null, 2));
        console.log("[Frontend] configure defaultFields:", JSON.stringify(structure.defaultFields, null, 2));
        setAiAnalysisResult({
          classification,
          semanticStructure: (analyzeResult.semanticStructure ?? null) as TemplateSemanticStructure | null,
        });
        setStep(2);
      } else {
        setAnalyzeError(
          analyzeResult.errors?.api?.[0] ||
            analyzeResult.errors?.network?.[0] ||
            (isReplace
              ? "Analysis failed. Template replaced - you can configure manually."
              : "Analysis failed. Template created - you can configure manually.")
        );
        setStep(2);
      }
    } catch {
      setAnalyzeError(
        isReplace ? "Replace failed. Please try again." : "Upload failed. Please try again.",
      );
    } finally {
      setIsUploading(false);
    }
  }

  function handleSkipToManual() {
    if (!createdTemplateId) return;

    const formData = new FormData();
    formData.set("structure", JSON.stringify({ variables: [], loops: [] }));
    formData.set("lockedFields", JSON.stringify({}));

    configureStructureAction(formData);
  }

  const classification = aiAnalysisResult?.classification;
  const totalVars = classification?.variables.length ?? 0;
  const totalLoops = classification?.loops.length ?? 0;
  const totalLocked = classification
    ? classification.variables.filter((v) => v.locked).length +
      classification.lockedFields.length
    : 0;
  const formKey = isReplace && existingTemplate ? `replace-${existingTemplate.id}` : "create";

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
      <DialogContent
        className={cn(
          "flex flex-col",
          step === 1 ? "sm:max-w-lg!" : "sm:max-w-2xl!",
        )}
      >
        <DialogHeader>
          <DialogTitle>
            {step === 1
              ? isReplace
                ? "Replace template file"
                : "Upload New Template"
              : "Configure Template"}
          </DialogTitle>
          <DialogDescription>
            {step === 1
              ? isReplace
                ? "Upload a new .docx to replace the stored file, then review the extracted structure."
                : "Upload a .docx file and provide basic details."
              : "Review AI-detected fields. Lock fields and set values, then save."}
          </DialogDescription>
        </DialogHeader>

        {step === 1 && (
          <div key={formKey} className="flex flex-col gap-4">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="name">Template Name</FieldLabel>
                <Input
                  name="name"
                  defaultValue={existingTemplate?.name || ""}
                  placeholder="e.g. CICS Standard Syllabus"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="description">Description</FieldLabel>
                <Textarea
                  name="description"
                  defaultValue={existingTemplate?.description || ""}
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
              </Field>
            </FieldGroup>

            {analyzeError && (
              <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                {analyzeError}
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleUploadAndAnalyze}
                disabled={isUploading || templateFiles.length === 0}
              >
                {isUploading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" data-icon="inline-start" />
                    {isReplace ? "Replacing..." : "Uploading..."}
                  </>
                ) : (
                  isReplace ? "Replace & Analyze with AI" : "Upload & Analyze with AI"
                )}
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 2 && (
          <div className="grid gap-6">
            <form
              action={configureStructureAction}
              className="flex flex-col gap-4 max-h-[80svh]"
            >
              {classification && (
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
              )}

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
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSkipToManual}
                >
                  Skip (Manual)
                </Button>
                <Button type="submit">Save Configuration</Button>
              </DialogFooter>
            </form>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
