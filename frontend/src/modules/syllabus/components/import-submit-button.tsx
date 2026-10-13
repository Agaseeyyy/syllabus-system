"use client";
import { FileUp } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";

export function ImportSubmitButton({
  hasFile,
  onImport,
}: {
  hasFile: boolean;
  onImport: () => void;
}) {
  if (!hasFile) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="w-full inline-flex">
            <Button disabled className="w-full">
              <FileUp className="h-4 w-4" />
              <span>Import and Open Draft</span>
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6}>
          Upload a syllabus file to continue.
        </TooltipContent>
      </Tooltip>
    );
  }

  return (
    <Button onClick={onImport} className="w-full cursor-pointer">
      <FileUp className="h-4 w-4" />
      <span>Import and Open Draft</span>
    </Button>
  );
}
