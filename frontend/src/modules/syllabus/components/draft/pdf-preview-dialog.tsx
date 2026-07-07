"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Spinner } from "@/shared/components/ui/spinner";

type PdfPreviewDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fileUrl: string | null;
  isLoading: boolean;
  error?: string | null;
};

export function PdfPreviewDialog({
  open,
  onOpenChange,
  fileUrl,
  isLoading,
  error,
}: PdfPreviewDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[90vh] max-w-5xl! flex-col gap-0 p-0">
        <DialogHeader className="border-b px-4 py-3">
          <DialogTitle>Syllabus Preview</DialogTitle>
          <DialogDescription>
            Generated from the current draft contents.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 bg-muted/40">
          {isLoading ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
              <Spinner data-icon="inline-start" />
              Loading Preview...
            </div>
          ) : error ? (
            <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
              {error}
            </div>
          ) : fileUrl ? (
            <iframe
              className="h-full w-full border-0"
              src={`/pdfjs/web/viewer.html?file=${encodeURIComponent(fileUrl)}`}
              title="Syllabus PDF preview"
            />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
