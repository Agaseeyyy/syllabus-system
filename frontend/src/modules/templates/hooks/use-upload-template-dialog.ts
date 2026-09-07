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
    (isReplace ? "Could not replace template. Try again." : "Could not create template. Try again.")
  );
}

function analysisErrorMessage(result: ActionResult | null | undefined, isReplace: boolean): string {
  return (
    firstError(result, "api") ||
    firstError(result, "network") ||
    (isReplace
      ? "Analysis failed. The template was replaced. You can configure it manually."
      : "Analysis failed. The template was created. You can configure it manually.")
  );
}

export function useUploadTemplateWizard({
  existingTemplate,
  onSuccess,
}: {
  existingTemplate: ExistingTemplate | undefined;
  onSuccess?: (template: { id: string; name: string }) => void;
}): { state: UploadTemplateWizardState; actions: UploadTemplateWizardActions } {
  const isReplace = Boolean(existingTemplate?.id);

  const [step] = useState<1 | 2>(1);
  const [templateFiles, setTemplateFiles] = useState<File[]>([]);
  const selectedFileRef = useRef<File | null>(null);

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

  function resetFileState() {
    setTemplateFiles([]);
    selectedFileRef.current = null;
  }

  function resetWizardPayload() {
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
    successMessage: "Saved template configuration.",
    errorMessage: "Could not save template configuration. Try again.",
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

      onSuccess?.({
        id: createResult.templateId,
        name: metadata.name,
      });
    } catch {
      setAnalyzeError(
        isReplace
          ? "Could not replace template. Try again."
          : "Could not upload template. Try again.",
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

  const formKey =
    isReplace && existingTemplate ? `replace-${existingTemplate.id}` : "create";

  return {
    state: {
      step,
      templateFiles,
      isUploading,
      analyzeError,
      createdTemplateId,
      classification: null,
      templateMetadata,
      initialStructure: {
        structure: { variables: [], loops: [] },
        lockedFields: {},
        defaultFields: {},
      },
      totalVars: 0,
      totalLoops: 0,
      totalLocked: 0,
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
