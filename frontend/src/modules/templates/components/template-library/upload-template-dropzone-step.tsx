"use client";

import { Loader2 } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { DialogFooter } from "@/shared/components/ui/dialog";
import {
  Field,
  FieldGroup,
  FieldLabel,
} from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { FileUploadDropzone5 } from "@/shared/components/forms/file-upload-dropzone";

const DOCX_ACCEPT =
  ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_TEMPLATE_BYTES = 10 * 1024 * 1024;

export type ExistingTemplate = {
  id: string;
  name: string;
  description?: string | null;
};

export type UploadTemplateDropzoneStepProps = {
  existingTemplate: ExistingTemplate | undefined;
  isReplace: boolean;
  formKey: string;
  templateFiles: File[];
  isUploading: boolean;
  analyzeError: string | null;
  templateName: string;
  templateDescription: string;
  onTemplateFilesChange: (files: File[]) => void;
  onSelectedFileChange: (file: File | null) => void;
  onTemplateNameChange: (name: string) => void;
  onTemplateDescriptionChange: (description: string) => void;
  onCancel: () => void;
  onUploadAndAnalyze: () => void;
};

export function UploadTemplateDropzoneStep({
  existingTemplate,
  isReplace,
  formKey,
  templateFiles,
  isUploading,
  analyzeError,
  templateName,
  templateDescription,
  onTemplateFilesChange,
  onSelectedFileChange,
  onTemplateNameChange,
  onTemplateDescriptionChange,
  onCancel,
  onUploadAndAnalyze,
}: UploadTemplateDropzoneStepProps) {
  return (
    <div key={formKey} className="flex flex-col gap-4">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="name">Template Name</FieldLabel>
          <Input
            name="name"
            value={templateName}
            onChange={(e) => onTemplateNameChange(e.target.value)}
            placeholder="e.g. CICS Standard Syllabus"
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="description">Description</FieldLabel>
          <Textarea
            name="description"
            value={templateDescription}
            onChange={(e) => onTemplateDescriptionChange(e.target.value)}
            placeholder="Add notes for this template (optional)…"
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
            subheading="DOCX files only (max 10 MB)."
            browseLabel="Select file"
            value={templateFiles}
            onValueChange={(files: File[]) => {
              const last = files.at(-1);
              const next = last ? [last] : [];
              onTemplateFilesChange(next);
              onSelectedFileChange(last ?? null);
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
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          onClick={onUploadAndAnalyze}
          disabled={isUploading || templateFiles.length === 0}
        >
          {isUploading ? (
            <>
              <Loader2 className="size-4 animate-spin" data-icon="inline-start" />
              {isReplace ? "Replacing…" : "Uploading…"}
            </>
          ) : (
            isReplace ? "Replace and Analyze with AI" : "Upload and Analyze with AI"
          )}
        </Button>
      </DialogFooter>
    </div>
  );
}
