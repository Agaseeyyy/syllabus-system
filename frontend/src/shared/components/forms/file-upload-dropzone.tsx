"use client";

import { FileText, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/shared/components/ui/button";
import {
  FileUpload,
  FileUploadDropzone,
  FileUploadItem,
  FileUploadItemDelete,
  FileUploadItemMetadata,
  FileUploadItemPreview,
  FileUploadList,
  FileUploadTrigger,
} from "@/shared/components/ui/file-upload";
import { cn } from "@/shared/utils/utils";

export const title = "Document Dropzone";

/** Controlled variant of the original snippet — same UI wiring as the demo below. */
export type FileUploadDropzone5Props = {
  value: File[];
  onValueChange: (files: File[]) => void;
  invalid?: boolean;
  accept?: string;
  maxFiles?: number;
  maxSize?: number;
  multiple?: boolean;
  className?: string;
  label?: string;
  heading?: string;
  subheading?: string;
  /** Label on the browse trigger (original demo used a fixed string). */
  browseLabel?: string;
  showRejectToast?: boolean;
};

export function FileUploadDropzone5({
  value,
  onValueChange,
  invalid,
  accept = ".pdf,.doc,.docx,.txt,.rtf",
  maxFiles = 5,
  maxSize = 10 * 1024 * 1024,
  multiple = true,
  className,
  label = "Document upload",
  heading = "Drop documents here",
  subheading = "PDF, DOC, DOCX, TXT, RTF (max 10MB)",
  browseLabel = "Browse Documents",
  showRejectToast = true,
}: FileUploadDropzone5Props) {
  const onFileReject = React.useCallback(
    (file: File, message: string) => {
      if (showRejectToast) {
        toast.error(message, {
          description: `"${file.name}" was rejected`,
        });
      }
    },
    [showRejectToast],
  );

  return (
    <FileUpload
      accept={accept}
      maxFiles={maxFiles}
      maxSize={maxSize}
      className={cn("w-full max-w-md", className)}
      value={value}
      onValueChange={onValueChange}
      onFileReject={onFileReject}
      invalid={invalid}
      label={label}
      multiple={multiple}
    >
      <FileUploadDropzone className="min-h-[160px]">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="rounded-full border-2 border-dashed border-muted-foreground/25 p-4">
            <FileText className="size-8 text-muted-foreground" />
          </div>
          <div>
            <p className="font-semibold">{heading}</p>
            <p className="text-sm text-muted-foreground">{subheading}</p>
          </div>
          <FileUploadTrigger asChild>
            <Button variant="outline">{browseLabel}</Button>
          </FileUploadTrigger>
        </div>
      </FileUploadDropzone>
      <FileUploadList>
        {value.map((file, index) => (
          <FileUploadItem key={index} value={file}>
            <FileUploadItemPreview />
            <FileUploadItemMetadata />
            <FileUploadItemDelete asChild>
              <Button variant="ghost" size="icon" className="size-7">
                <X className="size-4" />
              </Button>
            </FileUploadItemDelete>
          </FileUploadItem>
        ))}
      </FileUploadList>
    </FileUpload>
  );
}

/** Original standalone demo — same props as before (`multiple`, `maxFiles={5}`, etc.). */
function Example() {
  const [files, setFiles] = React.useState<File[]>([]);

  return <FileUploadDropzone5 value={files} onValueChange={setFiles} />;
}

export default Example;
