"use client";

import {
  useActionState,
  useCallback,
  useRef,
  useState,
} from "react";

import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { analyzeTemplateById } from "@/modules/templates/actions/analyze-template-by-id.action";
import { configureStructure } from "@/modules/templates/actions/configure-structure.action";
import { uploadTemplate } from "@/modules/templates/actions/upload-template.action";
import {
  classificationToStructureWithDefaults,
} from "@/modules/templates/utils/classification/template-classification";
import type {
  LockedFieldsState,
  TemplateClassification,
  TemplateSemanticStructure,
} from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";
import type { ExistingTemplate } from "@/modules/templates/components/template-library/upload-template-dropzone-step";

export type UploadTemplateWizardState = {
  step: 1 | 2;
  templateFiles: File[];
  isUploading: boolean;
  analyzeError: string | null;
  createdTemplateId: string;
  classification: TemplateClassification | null;
  templateMetadata: { name: string; description: string };
  initialStructure: {
    structure: TemplateStructure;
    lockedFields: LockedFieldsState;
    defaultFields: LockedFieldsState;
  };
  totalVars: number;
  totalLoops: number;
  totalLocked: number;
  formKey: string;
};

export type UploadTemplateWizardActions = {
  configureStructureAction: (formData: FormData) => void;
  handleUploadAndAnalyze: () => Promise<void>;
  handleSkipToManual: () => void;
  resetFileState: () => void;
  resetWizardPayload: () => void;
  setTemplateFiles: (files: File[]) => void;
  setSelectedFile: (file: File | null) => void;
  setTemplateName: (name: string) => void;
  setTemplateDescription: (description: string) => void;
};

// ─── Pure helpers ─────────────────────────────────────────────────────────────

type ActionResult = {
  success?: boolean;
  templateId?: string;
  errors?: Record<string, unknown>;
};

function buildCreateFormData(opts: {
  file: File;
  metadata: { name: string; description: string };
  existingTemplateId?: string;
}): FormData {
  const formData = new FormData();
  formData.set("name", opts.metadata.name);
  formData.set("description", opts.metadata.description);
  formData.set("file", opts.file);
  if (opts.existingTemplateId) {
    formData.set("templateId", opts.existingTemplateId);
  }
  return formData;
}

function firstError(result: ActionResult | null | undefined, key: string): string {
  const value = result?.errors?.[key];
  return Array.isArray(value) ? value.join(", ") : "";
}

function uploadErrorMessage(result: ActionResult | null | undefined, isReplace: boolean): string {
  return (
    firstError(result, "name") ||
    firstError(result, "file") ||
    (isReplace ? "Failed to replace template" : "Failed to create template")
  );
}

function analysisErrorMessage(result: ActionResult | null | undefined, isReplace: boolean): string {
  return (
    firstError(result, "api") ||
    firstError(result, "network") ||
    (isReplace
      ? "Analysis failed. Template replaced - you can configure manually."
      : "Analysis failed. Template created - you can configure manually.")
  );
}

export function useUploadTemplateWizard({
  existingTemplate,
}: {
  existingTemplate: ExistingTemplate | undefined;
}): { state: UploadTemplateWizardState; actions: UploadTemplateWizardActions } {
  const isReplace = Boolean(existingTemplate?.id);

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
    setStep(1);
    setAiAnalysisResult(null);
    setAnalyzeError(null);
    setIsUploading(false);
    setCreatedTemplateId("");
    setTemplateMetadata({
      name: existingTemplate?.name ?? "",
      description: existingTemplate?.description ?? "",
    });
  }

  useActionFeedback({
    state: configureStructureState,
    successMessage: "Template configuration saved!",
    errorMessage: "Failed to save configuration!",
    onSuccess: () => {
      resetWizardPayload();
    },
  });

  async function handleUploadAndAnalyze() {
    const file = selectedFileRef.current;
    if (!file) return;

    setIsUploading(true);
    setAnalyzeError(null);

    try {
      const metadata = {
        name: templateMetadata.name || "Untitled Template",
        description: templateMetadata.description || "",
      };

      const createResult = await uploadTemplate(
        undefined,
        buildCreateFormData({
          file,
          metadata,
          existingTemplateId: existingTemplate?.id,
        }),
      );

      if (!createResult?.success || !createResult?.templateId) {
        setAnalyzeError(uploadErrorMessage(createResult, isReplace));
        return;
      }

      setCreatedTemplateId(createResult.templateId);
      setTemplateMetadata(metadata);

      const analyzeResult = await analyzeTemplateById(createResult.templateId);

      if (analyzeResult.success && analyzeResult.classification) {
        setAiAnalysisResult({
          classification: analyzeResult.classification as TemplateClassification,
          semanticStructure: (analyzeResult.semanticStructure ??
            null) as TemplateSemanticStructure | null,
        });
      } else {
        setAnalyzeError(analysisErrorMessage(analyzeResult, isReplace));
      }
      setStep(2);
    } catch {
      setAnalyzeError(
        isReplace
          ? "Replace failed. Please try again."
          : "Upload failed. Please try again.",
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
  const formKey =
    isReplace && existingTemplate ? `replace-${existingTemplate.id}` : "create";

  return {
    state: {
      step,
      templateFiles,
      isUploading,
      analyzeError,
      createdTemplateId,
      classification: classification ?? null,
      templateMetadata,
      initialStructure,
      totalVars,
      totalLoops,
      totalLocked,
      formKey,
    },
    actions: {
      configureStructureAction,
      handleUploadAndAnalyze,
      handleSkipToManual,
      resetFileState,
      resetWizardPayload,
      setTemplateFiles,
      setSelectedFile: (file) => {
        selectedFileRef.current = file;
      },
      setTemplateName: (name) =>
        setTemplateMetadata((prev) => ({ ...prev, name })),
      setTemplateDescription: (description) =>
        setTemplateMetadata((prev) => ({ ...prev, description })),
    },
  };
}
