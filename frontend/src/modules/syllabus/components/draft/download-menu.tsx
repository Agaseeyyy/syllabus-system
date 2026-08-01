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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";

type DownloadMenuProps = {
  onDownload: (format: DownloadFormat) => void;
  downloadingFormat?: DownloadFormat | null;
  variant?: "default" | "icon";
};

export function DownloadMenu({
  onDownload,
  downloadingFormat,
  variant = "default",
}: DownloadMenuProps) {
  const isDownloading =
    downloadingFormat !== null && downloadingFormat !== undefined;

  if (variant === "icon") {
    return (
      <Tooltip>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                disabled={isDownloading}
                aria-label="Download"
              >
                {isDownloading ? <Spinner /> : <DownloadIcon />}
              </Button>
            </TooltipTrigger>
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
        <TooltipContent sideOffset={8}>Download</TooltipContent>
      </Tooltip>
    );
  }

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
