"use client";
import { FileUp } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";

export function ImportSubmitButton({
  hasFile,
  hasTemplate,
  onImport,
}: {
  hasFile: boolean;
  hasTemplate: boolean;
  onImport: () => void;
}) {
  if (!hasFile || !hasTemplate) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="w-full inline-flex">
            <Button disabled className="w-full gap-2 opacity-60">
              <FileUp className="h-4 w-4" />
              <span>Import and Open Draft</span>
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6}>
          {!hasFile && !hasTemplate
            ? "Upload a syllabus file and select a template to continue."
            : !hasFile
              ? "Upload a syllabus file to continue."
              : "Select a template to continue."}
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <Button onClick={onImport} className="w-full gap-2 cursor-pointer">
      <FileUp className="h-4 w-4" />
      <span>Import and Open Draft</span>
    </Button>
  );
}
