"use client";

import { DownloadIcon, FileTextIcon } from "lucide-react";

import type { DownloadFormat } from "@/modules/syllabus/types/download";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { Spinner } from "@/shared/components/ui/spinner";

type DownloadMenuProps = {
  onDownload: (format: DownloadFormat) => void;
  downloadingFormat?: DownloadFormat | null;
};

export function DownloadMenu({
  onDownload,
  downloadingFormat,
}: DownloadMenuProps) {
  const isDownloading =
    downloadingFormat !== null && downloadingFormat !== undefined;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="text-xs" disabled={isDownloading}>
          {isDownloading ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <DownloadIcon data-icon="inline-start" />
          )}
          Download
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => onDownload("pdf")}>
            <FileTextIcon />
            As PDF
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onDownload("docx")}>
            <FileTextIcon />
            As DOCX
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
