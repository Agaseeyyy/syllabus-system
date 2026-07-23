"use client";

import {
  useActionState,
  useCallback,
  useEffect,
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

export function useUploadTemplateWizard({
  existingTemplate,
  open,
}: {
  existingTemplate: ExistingTemplate | undefined;
  open: boolean;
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

  useEffect(() => {
    if (open && isReplace) {
      resetFileState();
      resetWizardPayload();
    }
  }, [open, isReplace, existingTemplate?.id]);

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
            (isReplace ? "Failed to replace template" : "Failed to create template"),
        );
        setIsUploading(false);
        return;
      }

      setCreatedTemplateId(createResult.templateId);
      setTemplateMetadata(metadata);

      const analyzeResult = await analyzeTemplateById(createResult.templateId);

      console.log(
        "[Frontend] analyzeResult:",
        JSON.stringify(analyzeResult, null, 2),
      );

      if (analyzeResult.success && analyzeResult.classification) {
        const classification = analyzeResult.classification as TemplateClassification;
        const structure = classificationToStructureWithDefaults(
          classification,
          (analyzeResult.semanticStructure ?? null) as TemplateSemanticStructure | null,
        );
        console.log(
          "[Frontend] classificationToStructure:",
          JSON.stringify(structure, null, 2),
        );
        console.log(
          "[Frontend] configure lockedFields:",
          JSON.stringify(structure.lockedFields, null, 2),
        );
        console.log(
          "[Frontend] configure defaultFields:",
          JSON.stringify(structure.defaultFields, null, 2),
        );
        setAiAnalysisResult({
          classification,
          semanticStructure: (analyzeResult.semanticStructure ??
            null) as TemplateSemanticStructure | null,
        });
        setStep(2);
      } else {
        setAnalyzeError(
          analyzeResult.errors?.api?.[0] ||
            analyzeResult.errors?.network?.[0] ||
            (isReplace
              ? "Analysis failed. Template replaced - you can configure manually."
              : "Analysis failed. Template created - you can configure manually."),
        );
        setStep(2);
      }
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
